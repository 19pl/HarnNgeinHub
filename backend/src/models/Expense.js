const mongoose = require('mongoose');

// โครงสร้างข้อมูล (Schema) สำหรับรายการค่าใช้จ่ายแต่ละรายการ
const ExpenseSchema = new mongoose.Schema({
    // groupId ใช้ String เพื่อรองรับ UUIDv4 ที่ใช้ใน Group model
    groupId: {
        type: String,
        required: true,
        ref: 'Group',
    },
    // ชื่อคนจ่ายเงิน (ต้องเป็นหนึ่งในสมาชิกของกลุ่ม)
    payer: {
        type: String,
        required: true,
        trim: true,
        maxlength: [100, 'Payer name must not exceed 100 characters'],
    },
    // จำนวนเงิน (ต้องมากกว่า 0 และไม่เกิน 10 ล้าน)
    amount: {
        type: Number,
        required: true,
        min: [0.01, 'Amount must be greater than 0'],
        max: [10000000, 'Amount must not exceed 10,000,000'],
    },
    // รายละเอียดเพิ่มเติม เช่น ค่าข้าว, ค่าเดินทาง (ไม่บังคับกรอก)
    detail: {
        type: String,
        trim: true,
        maxlength: [500, 'Detail must not exceed 500 characters'],
        default: '',
    },
}, { timestamps: true }); // เก็บ createdAt และ updatedAt อัตโนมัติ

module.exports = mongoose.model('Expense', ExpenseSchema);
