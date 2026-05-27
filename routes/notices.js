// 📁 server/routes/notices.js
const express = require('express');
const router = express.Router();
const db = require('../db');

// ✅ 공지사항 전체 조회
router.get('/', (req, res) => {
    const sql = 'SELECT * FROM notices ORDER BY date DESC';
    db.query(sql, (err, results) => {
        if (err) {
            console.error('DB 조회 오류:', err);
            return res.status(500).json({ success: false, message: 'DB 조회 오류', error: err });
        }
        res.json({ success: true, notices: results });
    });
});

// ✅ 공지사항 등록
router.post('/', (req, res) => {
    const { title, content } = req.body;

    if (!title?.trim() || !content?.trim()) {
        return res.status(400).json({ success: false, message: '제목과 내용을 모두 입력해주세요.' });
    }

    const sql = 'INSERT INTO notices (title, content) VALUES (?, ?)';
    db.query(sql, [title.trim(), content.trim()], (err, result) => {
        if (err) {
            console.error('DB 저장 오류:', err);
            return res.status(500).json({ success: false, message: 'DB 저장 오류', error: err });
        }

        const fetchSql = 'SELECT * FROM notices WHERE id = ?';
        db.query(fetchSql, [result.insertId], (err2, rows) => {
            if (err2 || !rows.length) {
                return res.status(201).json({
                    success: true,
                    notice: { id: result.insertId, title, content, date: new Date().toISOString() }
                });
            }
            res.status(201).json({ success: true, notice: rows[0] });
        });
    });
});

// ✅ 공지사항 수정
router.put('/:id', (req, res) => {
    const { id } = req.params;
    const { title, content } = req.body;

    if (!title?.trim() || !content?.trim()) {
        return res.status(400).json({ success: false, message: '수정할 제목과 내용을 모두 입력해주세요.' });
    }

    const sql = 'UPDATE notices SET title = ?, content = ? WHERE id = ?';
    db.query(sql, [title.trim(), content.trim(), id], (err) => {
        if (err) {
            console.error('DB 수정 오류:', err);
            return res.status(500).json({ success: false, message: 'DB 수정 오류', error: err });
        }
        res.json({ success: true, message: '공지사항이 수정되었습니다.' });
    });
});

// ✅ 공지사항 삭제
router.delete('/:id', (req, res) => {
    const { id } = req.params;

    const sql = 'DELETE FROM notices WHERE id = ?';
    db.query(sql, [id], (err) => {
        if (err) {
            console.error('DB 삭제 오류:', err);
            return res.status(500).json({ success: false, message: 'DB 삭제 오류', error: err });
        }
        res.json({ success: true, message: '공지사항이 삭제되었습니다.' });
    });
});

module.exports = router;
