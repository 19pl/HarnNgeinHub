const express = require('express');
const path = require('path');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const cookieParser = require('cookie-parser');
const connectDB = require('./src/config/database');

// โหลดค่าจากไฟล์ .env เฉพาะตอนรันในเครื่อง (Production บน Vercel จะตั้งค่าผ่าน Dashboard)
if (process.env.NODE_ENV !== 'production') {
    require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
}

const app = express();
const PORT = process.env.PORT || 5000;

// เชื่อมต่อฐานข้อมูล MongoDB ทันทีที่เริ่มแอป เพื่อให้ Serverless Function นำ connection มาใช้ซ้ำได้
connectDB();

// ============================
// 🛡️ Security Middleware (ตั้งค่าความปลอดภัย)
// ============================

// ตั้งค่า HTTP Security Headers และ Content Security Policy (CSP) จำกัดแหล่งที่มาของสคริปต์/ฟอนต์/รูปภาพ
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
            fontSrc: ["'self'", "https://fonts.gstatic.com"],
            scriptSrc: ["'self'"],
            imgSrc: ["'self'", "data:", "https://lh3.googleusercontent.com"],
            connectSrc: ["'self'"],
        },
    },
}));

// ตั้งค่า CORS: Production ไม่อนุญาตให้เว็บอื่นยิง API ข้ามโดเมน, Local อนุญาตเฉพาะ localhost
app.use(cors({
    origin: process.env.NODE_ENV === 'production'
        ? false // Same-origin only in production
        : `http://localhost:${PORT}`,
    credentials: true,
}));

// จำกัดจำนวน Request รวมทั้งหมด (100 ครั้ง / 15 นาที) ป้องกันการยิงถล่มเซิร์ฟเวอร์
const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests, please try again later.' },
});
app.use(globalLimiter);

// จำกัดจำนวน Request สำหรับการเขียน/แก้ไขข้อมูล (20 ครั้ง / 15 นาที)
const writeLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many write requests, please slow down.' },
});

// จำกัดจำนวน Request สำหรับการล็อกอิน/สมัครสมาชิก (10 ครั้ง / 15 นาที) ป้องกัน Brute-force
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many auth attempts, please try again later.' },
});

// ============================
// General Middleware (ตัวกลางจัดการข้อมูลทั่วไป)
// ============================

app.use(cookieParser()); // อ่าน Cookie จาก Request (ใช้สำหรับอ่าน JWT token)
app.use(express.json({ limit: '10kb' })); // แปลง JSON body และจำกัดขนาดไม่เกิน 10kb ป้องกัน Payload ใหญ่เกิน

// ============================
// API Routes (เส้นทาง API)
// ============================

// เส้นทางจัดการบัญชีผู้ใช้ (register, login, logout, me) พร้อมตัวจำกัดอัตราการยิง
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth', require('./src/routes/auth'));

// กำหนด Rate Limiter สำหรับการสร้าง/แก้ไขกลุ่มและค่าใช้จ่าย
app.use('/api/groups', writeLimiter);
app.use('/api/expenses', writeLimiter);

// เส้นทาง API หลักของแอป (กลุ่มและรายการค่าใช้จ่าย)
app.use('/api', require('./src/routes/api'));

// จัดการกรณีเรียก API endpoint ที่ไม่มีอยู่จริง -> ส่ง 404
app.use('/api/*', (req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
});

// ============================
// Static Frontend & Server Setup
// ============================

// ถ้ารันในเครื่อง (ไม่ใช่บน Vercel) ให้ Express เสิร์ฟไฟล์หน้าบ้าน (public/) และเปิดพอร์ตฟังคำขอ
if (!process.env.VERCEL) {
    // 🏠 LOCAL DEVELOPMENT
    app.use(express.static(path.join(__dirname, '../public')));
    
    app.get('*', (req, res) => {
        res.sendFile(path.join(__dirname, '../public', 'index.html'));
    });

    app.listen(PORT, () => {
        console.log(`✅ Server is running on http://localhost:${PORT}`);
        console.log(`🛡️  Helmet, CORS, and Rate Limiting are ACTIVE`);
    });
}

// ☁️ VERCEL DEPLOYMENT
// Export ตัว app ออกไปให้ Vercel Serverless Functions เรียกใช้งาน
module.exports = app;