const mongoose = require('mongoose');
const { v4: uuidv4 } = require('uuid');

// โครงสร้างข้อมูล (Schema) สำหรับกลุ่มหารเงิน
const GroupSchema = new mongoose.Schema({
    // ใช้ UUID v4 แทน MongoDB ObjectId เพื่อป้องกัน ObjectId Enumeration
    _id: {
        type: String,
        default: uuidv4,
    },
    // ชื่อกลุ่ม เช่น ทริปเชียงใหม่, ค่าข้าวออฟฟิศ
    name: {
        type: String,
        required: true,
        trim: true,
        maxlength: [100, 'Group name must not exceed 100 characters'],
    },
    // รายชื่อสมาชิกในกลุ่ม (ต้องมี 1 - 50 คน)
    members: {
        type: [String],
        required: true,
        validate: {
            validator: (arr) => arr.length > 0 && arr.length <= 50,
            message: 'Group must have between 1 and 50 members',
        },
    },
    // รหัสผู้ใช้ที่สร้างกลุ่ม (อ้างอิงจาก User collection)
    creatorId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null,
    },
}, { timestamps: true, _id: false });

module.exports = mongoose.model('Group', GroupSchema);
