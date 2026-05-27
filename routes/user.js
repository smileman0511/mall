// routes/user.js
const express = require('express');
const router = express.Router();
const db = require('../db');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// 업로드 디렉토리 없으면 생성
const uploadDir = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir);
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname);
        const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1E9)}${ext}`;
        cb(null, uniqueName);
    },
});

const upload = multer({ storage });

/**
 * 사용자 정보 조회 (+추가: 리뷰 평균/개수)
 * - 기존 응답(nickname, email, address, image)은 그대로 유지
 * - 추가 필드:
 *    rating: reviews.target_id = users.userid 의 평균 (소수 1자리)
 *    ratingCount: 해당 리뷰 개수
 */
router.get('/:userid', (req, res) => {
    const { userid } = req.params;

    const sql = `
        SELECT 
            u.nickname, 
            u.email, 
            u.address, 
            u.image,
            /* 평균/개수 추가: 프로필에서 바로 사용 가능 */
            COALESCE((
              SELECT ROUND(AVG(r.rating), 1)
              FROM reviews r
              WHERE r.target_id = u.userid
            ), 0) AS rating,
            (
              SELECT COUNT(*)
              FROM reviews r
              WHERE r.target_id = u.userid
            ) AS ratingCount
        FROM users u
        WHERE u.id = ?
        LIMIT 1
    `;

    db.query(sql, [userid], (err, results) => {
        if (err) {
            console.error('사용자 조회 실패:', err);
            return res.status(500).json({ success: false });
        }
        if (results.length === 0) {
            return res.status(404).json({ success: false, message: '사용자를 찾을 수 없습니다.' });
        }
        res.json({ success: true, user: results[0] });
    });
});

// 프로필 이미지 업로드
router.post('/upload/:userid', upload.single('image'), (req, res) => {
    const { userid } = req.params;

    if (!req.file) {
        return res.status(400).json({ success: false, message: '이미지 파일이 없습니다.' });
    }

    const imageUrl = `/uploads/${req.file.filename}`; // 상대경로 저장

    const sql = 'UPDATE users SET image = ? WHERE id = ?';
    db.query(sql, [imageUrl, userid], (err) => {
        if (err) {
            console.error('이미지 저장 오류:', err);
            return res.status(500).json({ success: false, message: '이미지 저장 실패' });
        }

        const getUserSql = `
          SELECT 
            nickname, email, address, image,
            /* 업로드 응답에도 동일 계산을 원하면 아래 두 줄을 추가해도 됨 (선택) */
            COALESCE((SELECT ROUND(AVG(r.rating),1) FROM reviews r WHERE r.target_id = u.userid), 0) AS rating,
            (SELECT COUNT(*) FROM reviews r WHERE r.target_id = u.userid) AS ratingCount
          FROM users u WHERE id = ?`;
        db.query(getUserSql, [userid], (err2, results) => {
            if (err2) {
                console.error('업로드 후 사용자 정보 조회 오류:', err2);
                // 이미지 저장은 완료, 사용자 정보만 실패
                return res.status(500).json({ success: true, image: imageUrl, message: '이미지는 저장되었으나 사용자 정보 조회 실패' });
            }

            res.json({ success: true, message: '이미지 업로드 완료', image: imageUrl, user: results[0] });
        });
    });
});

module.exports = router;
