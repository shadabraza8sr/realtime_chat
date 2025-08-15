const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');
const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');

dotenv.config();
console.log('MONGO_URI:', process.env.MONGO_URI);

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Serve frontend
app.use(express.static(path.join(__dirname, 'client')));
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'client/index.html'));
});

// Auth routes
const authRoutes = require('./routes/auth');
app.use('/api/auth', authRoutes);

// ✅ Message Schema
const messageSchema = new mongoose.Schema({
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    text: { type: String, required: true },
    time: { type: Date, default: Date.now }
});
const Message = mongoose.model('Message', messageSchema);

// MongoDB connection
mongoose.connect(process.env.MONGO_URI)
    .then(() => console.log('MongoDB connected'))
    .catch(err => console.log('MongoDB connection error:', err));

// Start server
const server = app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});

// Socket.io
const io = new Server(server, { cors: { origin: '*' } });

io.use((socket, next) => {
    const token = socket.handshake.auth.token;
    if (!token) return next(new Error('Authentication error: Token required'));
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        socket.userId = decoded.id;
        next();
    } catch (err) {
        return next(new Error('Authentication error: Invalid token'));
    }
});

io.on('connection', async (socket) => {
    console.log('A user connected:', socket.userId);

    // ✅ Send old messages to the user
    const oldMessages = await Message.find().sort({ time: 1 }).populate('sender', 'username');
    socket.emit('oldMessages', oldMessages);

    // ✅ Save and broadcast new message
    socket.on('chatMessage', async (msg) => {
        const message = new Message({
            sender: socket.userId,
            text: msg
        });
        await message.save();

        const populatedMsg = await message.populate('sender', 'username');
        io.emit('chatMessage', { userId: socket.userId, username: populatedMsg.sender.username, message: msg });
    });

    socket.on('disconnect', () => {
        console.log('User disconnected:', socket.userId);
    });
});
