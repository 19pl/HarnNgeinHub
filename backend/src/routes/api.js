const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const Group = require('../models/Group');
const Expense = require('../models/Expense');

const JWT_SECRET = process.env.JWT_SECRET;

// ============================
// 🔐 Group-Level JWT Middleware
// ============================
// ตรวจสอบสิทธิ์การเข้าถึงกลุ่ม: รองรับทั้ง userToken (จาก Cookie ของผู้สร้างกลุ่ม)
// และ Group Token (Bearer Token ที่ออกให้ตอนสร้างกลุ่ม)
function requireGroupToken(req, res, next) {
    // กรณีผู้ใช้ล็อกอินผ่านหน้าเว็บและมี userToken cookie ให้แนบ userId ไปตรวจสิทธิ์ผู้สร้างกลุ่มต่อใน route
    const userToken = req.cookies?.userToken;
    const groupIdFromParam = req.params.groupId || req.body.groupId;
    
    if (userToken) {
        try {
            const decodedUser = jwt.verify(userToken, JWT_SECRET);
            req.userId = decodedUser.sub;
            req.groupId = groupIdFromParam;
            return next();
        } catch (err) {}
    }

    // กรณีไม่มี userToken ให้ตรวจสอบ Group Token จาก Authorization header (Bearer <token>)
    const authHeader = req.headers['authorization'];
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Unauthorized: Missing token' });
    }
    const token = authHeader.split(' ')[1];
    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        // ตรวจสอบว่า groupId ใน token ตรงกับกลุ่มที่กำลังร้องขอ
        if (decoded.groupId !== groupIdFromParam) {
            return res.status(403).json({ error: 'Forbidden: Token does not match this group' });
        }
        req.groupId = decoded.groupId;
        next();
    } catch (err) {
        return res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
    }
}

// ============================
// 📌 1. Create a new group
// ============================
// POST /api/groups — Public (no token needed, just creating)
router.post('/groups', async (req, res) => {
    try {
        // รับเฉพาะ field ที่อนุญาต (ป้องกัน Mass Assignment)
        const name = typeof req.body.name === 'string' ? req.body.name.trim() : null;
        const members = req.body.members;

        // Validate input
        if (!name || name.length === 0) {
            return res.status(400).json({ error: 'Group name is required' });
        }
        if (name.length > 100) {
            return res.status(400).json({ error: 'Group name must not exceed 100 characters' });
        }
        if (!Array.isArray(members) || members.length === 0) {
            return res.status(400).json({ error: 'At least one member is required' });
        }
        if (members.length > 50) {
            return res.status(400).json({ error: 'Group cannot have more than 50 members' });
        }
        // Sanitize members array: รับแค่ string, ตัด whitespace
        const sanitizedMembers = members
            .filter(m => typeof m === 'string' && m.trim().length > 0)
            .map(m => m.trim().substring(0, 100));

        if (sanitizedMembers.length === 0) {
            return res.status(400).json({ error: 'At least one valid member name is required' });
        }

        // ตรวจสอบว่ามี userToken แนบมาด้วยหรือไม่ เพื่อผูก creatorId กับบัญชีผู้ใช้ที่สร้างกลุ่ม
        let creatorId = null;
        const userToken = req.cookies?.userToken || (req.headers.authorization || '').replace(/^Bearer\s+/, '');
        if (userToken) {
            try {
                const decodedUser = jwt.verify(userToken, JWT_SECRET);
                creatorId = decodedUser.sub;
            } catch (err) {
                // หาก token ไม่ถูกต้อง ให้ข้ามไป (สร้างกลุ่มแบบไม่ระบุเจ้าของได้)
            }
        }

        const newGroup = new Group({ name, members: sanitizedMembers, creatorId });
        await newGroup.save();

        // ออก JWT token สำหรับกลุ่มนี้ (หมดอายุ 7 วัน)
        const token = jwt.sign(
            { groupId: newGroup._id },
            JWT_SECRET,
            { expiresIn: '7d' }
        );

        res.status(201).json({
            id: newGroup._id,
            name: newGroup.name,
            members: newGroup.members,
            token, // ส่ง token กลับไปให้ frontend เก็บ
        });
    } catch (error) {
        console.error('Error creating group:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

// ============================
// 📌 2. Add an expense
// ============================
// POST /api/expenses — 🔐 Requires Group Token
router.post('/expenses', (req, res, next) => {
    // inject groupId from body into params for middleware check
    req.params.groupId = req.body.groupId;
    next();
}, requireGroupToken, async (req, res) => {
    try {
        // รับเฉพาะ field ที่อนุญาต (ป้องกัน Mass Assignment)
        const groupId = typeof req.body.groupId === 'string' ? req.body.groupId.trim() : null;
        const payer = typeof req.body.payer === 'string' ? req.body.payer.trim() : null;
        const rawAmount = req.body.amount;
        const detail = typeof req.body.detail === 'string' ? req.body.detail.trim().substring(0, 500) : '';

        // Validate groupId
        if (!groupId) {
            return res.status(400).json({ error: 'groupId is required' });
        }
        // Validate payer
        if (!payer || payer.length === 0) {
            return res.status(400).json({ error: 'Payer is required' });
        }
        // Validate amount เป็นตัวเลข, มากกว่า 0, ไม่ใช่ Infinity/NaN
        const amount = Number(rawAmount);
        if (isNaN(amount) || !isFinite(amount) || amount <= 0) {
            return res.status(400).json({ error: 'Amount must be a positive number' });
        }
        if (amount > 10000000) {
            return res.status(400).json({ error: 'Amount must not exceed 10,000,000' });
        }

        // ตรวจสอบว่า group นั้นมีอยู่จริง
        const group = await Group.findById(groupId);
        if (!group) {
            return res.status(404).json({ error: 'Group not found' });
        }
        
        if (req.userId && group.creatorId?.toString() !== req.userId) {
            return res.status(403).json({ error: 'Forbidden' });
        }

        // ตรวจสอบว่า payer เป็นสมาชิกในกลุ่ม
        if (!group.members.includes(payer)) {
            return res.status(400).json({ error: 'Payer must be a member of the group' });
        }

        const newExpense = new Expense({ groupId, payer, amount, detail });
        await newExpense.save();

        res.status(201).json({ success: true, expense: newExpense });
    } catch (error) {
        console.error('Error adding expense:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

// ============================
// 📌 3. Get summary for a group
// ============================
// GET /api/summary/:groupId — 🔐 Requires Group Token
router.get('/summary/:groupId', requireGroupToken, async (req, res) => {
    try {
        const { groupId } = req.params;

        const group = await Group.findById(groupId);
        if (!group) return res.status(404).json({ error: 'Group not found' });

        if (req.userId && group.creatorId?.toString() !== req.userId) {
            return res.status(403).json({ error: 'Forbidden' });
        }

        // ดึงรายการค่าใช้จ่ายทั้งหมดของกลุ่มนี้
        const expenses = await Expense.find({ groupId });

        // รวมยอดค่าใช้จ่ายทั้งหมด และยอดที่สมาชิกแต่ละคนจ่ายไป
        let totalExpense = 0;
        const paidByMember = {};
        group.members.forEach(m => paidByMember[m] = 0);

        expenses.forEach(e => {
            totalExpense += e.amount;
            if (paidByMember[e.payer] !== undefined) {
                paidByMember[e.payer] += e.amount;
            }
        });

        // คำนวณยอดเฉลี่ยต่อคน (หารเท่ากันทุกคน)
        const perPerson = group.members.length > 0 ? totalExpense / group.members.length : 0;

        // คำนวณยอดคงเหลือของแต่ละคน (บวก = จ่ายเกิน/เจ้าหนี้, ลบ = จ่ายขาด/ลูกหนี้)
        const balances = {};
        group.members.forEach(m => {
            balances[m] = paidByMember[m] - perPerson;
        });

        // แยกรายชื่อลูกหนี้ (debtors) และเจ้าหนี้ (creditors) โดยตัดเศษทศนิยมเล็กน้อย (< 0.01)
        const debtors = [];
        const creditors = [];

        for (const m in balances) {
            if (balances[m] < -0.01) debtors.push({ name: m, amount: -balances[m] });
            else if (balances[m] > 0.01) creditors.push({ name: m, amount: balances[m] });
        }

        // จับคู่โอนเงินคืนแบบ Greedy เพื่อลดจำนวนครั้งในการโอนให้เหลือน้อยที่สุด
        const transactions = [];
        let i = 0, j = 0;

        while (i < debtors.length && j < creditors.length) {
            const debtor = debtors[i];
            const creditor = creditors[j];
            const amount = Math.min(debtor.amount, creditor.amount);

            transactions.push({ from: debtor.name, to: creditor.name, amount });

            debtor.amount -= amount;
            creditor.amount -= amount;

            // ถ้าลูกหนี้จ่ายครบหรือเจ้าหนี้ได้รับครบแล้ว ให้เลื่อนไปคนถัดไป
            if (debtor.amount < 0.01) i++;
            if (creditor.amount < 0.01) j++;
        }

        res.json({ totalExpense, perPerson, transactions, expenses });
    } catch (error) {
        console.error('Error getting summary:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

// ============================
// 📌 4. ดึงประวัติกลุ่มของผู้ใช้ (Get User's Group History)
// ============================
// GET /api/user/groups — 🔐 ต้องล็อกอินก่อน
router.get('/user/groups', async (req, res) => {
    const token = req.cookies?.userToken || (req.headers.authorization || '').replace(/^Bearer\s+/, '');
    if (!token) return res.status(401).json({ error: 'Unauthorized' });

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        // ค้นหากลุ่มทั้งหมดที่ผู้ใช้นี้เป็นผู้สร้าง โดยเรียงจากใหม่ไปเก่า
        const groups = await Group.find({ creatorId: decoded.sub }).sort({ createdAt: -1 });
        res.json({ groups });
    } catch (err) {
        res.status(401).json({ error: 'Unauthorized' });
    }
});

// ============================
// 📌 5. ลบกลุ่มและรายการค่าใช้จ่ายทั้งหมด (Delete a Group)
// ============================
// DELETE /api/groups/:groupId — 🔐 ต้องเป็นผู้สร้างกลุ่มเท่านั้น
router.delete('/groups/:groupId', async (req, res) => {
    const token = req.cookies?.userToken || (req.headers.authorization || '').replace(/^Bearer\s+/, '');
    if (!token) return res.status(401).json({ error: 'Unauthorized' });

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        const group = await Group.findById(req.params.groupId);
        if (!group) return res.status(404).json({ error: 'Group not found' });
        
        // ตรวจสอบสิทธิ์ว่าผู้ที่ขอลบเป็นเจ้าของกลุ่มจริงหรือไม่
        if (group.creatorId?.toString() !== decoded.sub) {
            return res.status(403).json({ error: 'Forbidden: You are not the creator of this group' });
        }

        // ลบทั้งตัวกลุ่มและรายการค่าใช้จ่ายทั้งหมดที่ผูกกับกลุ่มนี้
        await Group.findByIdAndDelete(req.params.groupId);
        await Expense.deleteMany({ groupId: req.params.groupId });
        
        res.json({ success: true });
    } catch (err) {
        console.error('Error deleting group:', err);
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

module.exports = router;
