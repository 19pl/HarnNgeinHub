const mongoose = require('mongoose');

// ฟังก์ชันเชื่อมต่อฐานข้อมูล MongoDB ด้วย Mongoose
const connectDB = async () => {
    try {
        // ตรวจสอบว่ามีการตั้งค่า MONGO_URI ใน environment variables หรือไม่
        if (!process.env.MONGO_URI) {
            throw new Error("MONGO_URI is not defined in .env file");
        }
        await mongoose.connect(process.env.MONGO_URI);
        console.log('MongoDB Connected Successfully');
    } catch (error) {
        // หากเชื่อมต่อไม่สำเร็จ ให้แสดง Error และปิดโปรเซสทันที
        console.error('MongoDB Connection Failed:', error.message);
        process.exit(1);
    }
};

module.exports = connectDB;
