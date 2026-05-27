// server/routes/reviewSummary.js  (신규 파일)
// ======================================================================
const express = require('express');
const router = express.Router();
const db = require('../db'); // 프로젝트의 기존 DB 커넥션 사용

router.get('/summary/:userid', async (req, res) => {
    const { userid } = req.params;
    if (!userid || !/^\d+$/.test(String(userid))) {
        return res.status(400).json({ success: false, message: 'invalid userid' });
    }

    const sql = `
    SELECT 
      COALESCE(ROUND(AVG(rating), 1), 0) AS avgRating,
      COUNT(*) AS count
    FROM reviews
    WHERE target_id = ?
  `;

    try {
        const rows = await query(db, sql, [Number(userid)]);
        const row = rows?.[0] || {};
        return res.json({
            success: true,
            avgRating: Number(row.avgRating || 0),
            count: Number(row.count || 0),
        });
    } catch (err) {
        console.error('[reviews/summary] error:', err);
        return res.status(500).json({ success: false, message: 'server error' });
    }
});

// 콜백/프라미스 드라이버 차이 흡수
function query(conn, sql, params) {
    return new Promise((resolve, reject) => {
        if (typeof conn.query === 'function' && conn.query.length >= 2) {
            conn.query(sql, params, (err, results) => (err ? reject(err) : resolve(results)));
            return;
        }
        if (conn.promise && typeof conn.promise === 'function') {
            conn
                .promise()
                .query(sql, params)
                .then(([rows]) => resolve(rows))
                .catch(reject);
            return;
        }
        reject(new Error('Unsupported DB driver'));
    });
}

module.exports = router;