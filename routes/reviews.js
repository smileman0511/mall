// routes/reviews.js
const express = require('express');
const router = express.Router();
const db = require('../db');

/* ===================== 유틸 ===================== */

const stripEmoji = (txt = '') => String(txt).replace(/\p{Extended_Pictographic}/gu, '');

const normalizeKey = (v = '') =>
  String(v)
    .replace(/\u200B|\u200C|\u200D|\uFEFF/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const toUserid = (key) =>
  new Promise((resolve, reject) => {
    const k = normalizeKey(key);
    const isNum = /^\d+$/.test(k);
    const sql = isNum
      ? 'SELECT userid FROM users WHERE id=? OR LOWER(userid)=LOWER(?) OR LOWER(nickname)=LOWER(?) LIMIT 1'
      : 'SELECT userid FROM users WHERE LOWER(userid)=LOWER(?) OR LOWER(nickname)=LOWER(?) LIMIT 1';
    const params = isNum ? [Number(k), k, k] : [k, k];

    db.query(sql, params, (err, rows) => {
      if (err) return reject(err);
      if (!rows || !rows.length) return resolve(null);
      resolve(rows[0].userid);
    });
  });

// 스키마 보장: rating 컬럼 + (리뷰어,타겟) 유니크 제약
function ensureReviewsSchema() {
  // rating 컬럼
  db.query("SHOW COLUMNS FROM reviews LIKE 'rating'", (err, rows) => {
    if (!err && (!rows || !rows.length)) {
      console.log('[reviews ensure] adding rating column...');
      db.query(
        "ALTER TABLE reviews ADD COLUMN rating TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER target_id",
        (e2) => e2 ? console.error('[reviews ensure] alter rating error:', e2)
          : console.log('[reviews ensure] rating column added')
      );
    }
  });
  // 유니크 제약
  db.query("SHOW INDEX FROM reviews WHERE Key_name='uq_reviews_pair'", (err, rows) => {
    if (!err && (!rows || !rows.length)) {
      console.log('[reviews ensure] adding unique pair constraint...');
      db.query(
        "ALTER TABLE reviews ADD CONSTRAINT uq_reviews_pair UNIQUE (reviewer_id, target_id)",
        (e2) => e2 ? console.error('[reviews ensure] add unique error:', e2)
          : console.log('[reviews ensure] unique constraint added')
      );
    }
  });
}
ensureReviewsSchema();

function insertReviewWithAutoFix({ rUid, tUid, rating, comment }, done) {
  db.query(
    'INSERT INTO reviews (reviewer_id, target_id, rating, comment) VALUES (?,?,?,?)',
    [rUid, tUid, rating, comment],
    (e1, r1) => {
      if (!e1) return done(null, r1);

      // 유니크 위반(이미 작성함)
      if (e1.code === 'ER_DUP_ENTRY') {
        const dupErr = new Error('duplicate review');
        dupErr.code = 'ER_DUP_ENTRY';
        return done(dupErr);
      }

      // rating 컬럼 없음 → 자동 추가 후 재시도
      if (e1.code === 'ER_BAD_FIELD_ERROR' && /rating/i.test(e1.sqlMessage || '')) {
        console.warn('[reviews insert] rating column missing. attempting to add...');
        return db.query(
          "ALTER TABLE reviews ADD COLUMN rating TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER target_id",
          (e2) => {
            if (e2) return done(e2);
            db.query(
              'INSERT INTO reviews (reviewer_id, target_id, rating, comment) VALUES (?,?,?,?)',
              [rUid, tUid, rating, comment],
              done
            );
          }
        );
      }

      // 문자셋 문제(이모지 등) → 폴백
      if (e1.code === 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD') {
        const safe = stripEmoji(comment);
        return db.query(
          'INSERT INTO reviews (reviewer_id, target_id, rating, comment) VALUES (?,?,?,?)',
          [rUid, tUid, rating, safe],
          done
        );
      }

      return done(e1);
    }
  );
}

/* ===================== 라우트 ===================== */

// 사용자 해석 (닉네임/아이디/숫자PK)
router.get('/resolve-user', (req, res) => {
  const raw = String(req.query.nickname || '');
  const key = normalizeKey(raw);
  if (!key) return res.status(400).json({ success: false, message: 'nickname required' });

  const isNum = /^\d+$/.test(key);
  const sql = isNum
    ? 'SELECT userid, nickname, image FROM users WHERE id=? OR LOWER(userid)=LOWER(?) OR LOWER(nickname)=LOWER(?) LIMIT 1'
    : 'SELECT userid, nickname, image FROM users WHERE LOWER(userid)=LOWER(?) OR LOWER(nickname)=LOWER(?) LIMIT 1';
  const params = isNum ? [Number(key), key, key] : [key, key];

  db.query(sql, params, (err, rows) => {
    if (err) return res.status(500).json({ success: false, message: '서버 오류' });
    if (!rows?.length) return res.status(404).json({ success: false, message: `user not found: "${key}"` });
    res.json({ success: true, user: rows[0] });
  });
});

// 후기 목록(최신순)
router.get('/:userId', (req, res) => {
  const userId = normalizeKey(req.params.userId);
  const sql = `
    SELECT r.id, r.comment, r.rating, r.created_at,
           u.nickname AS reviewer_name,
           u.image    AS reviewer_profile
      FROM reviews r
      JOIN users u ON r.reviewer_id = u.userid
     WHERE r.target_id = ?
     ORDER BY r.created_at DESC
  `;
  db.query(sql, [userId], (err, rows) => {
    if (err) return res.status(500).json({ success: false, message: '서버 오류' });
    res.json({ success: true, reviews: rows || [] });
  });
});

// 후기 등록(1인 1개 제한)
router.post('/', async (req, res) => {
  console.log('[POST /reviews] body =', req.body);

  let { reviewerId, targetId, comment, rating } = req.body || {};
  const rawReviewer = String(reviewerId ?? '');
  const rawTarget = String(targetId ?? '');

  reviewerId = normalizeKey(rawReviewer);
  targetId = normalizeKey(rawTarget);
  comment = String(comment ?? '').trim();
  rating = Number.isFinite(+rating) ? Math.max(0, Math.min(5, +rating)) : 0;

  if (!reviewerId || !targetId || !comment) {
    console.warn('[POST /reviews] missing', { reviewerId, targetId, hasComment: !!comment });
    return res.status(400).json({ success: false, message: '필수 값(reviewerId, targetId, comment) 누락' });
  }

  try {
    const rUid = await toUserid(reviewerId);
    const tUid = await toUserid(targetId);

    console.log('[POST /reviews] resolve', {
      reviewerId_in: rawReviewer, reviewer_resolved: rUid,
      targetId_in: rawTarget, target_resolved: tUid,
    });

    if (!rUid) return res.status(400).json({ success: false, message: '존재하지 않는 사용자입니다.(작성자)' });
    if (!tUid) return res.status(400).json({ success: false, message: '존재하지 않는 사용자입니다.(대상)' });

    // 최종 INSERT
    insertReviewWithAutoFix({ rUid, tUid, rating, comment }, (e, r) => {
      if (e) {
        if (e.code === 'ER_DUP_ENTRY') {
          return res.status(409).json({
            success: false,
            message: '이미 이 사용자에 대한 후기를 등록하셨습니다.',
          });
        }
        console.error('[REVIEWS INSERT ERR]', e);
        return res.status(500).json({ success: false, message: 'DB 오류' });
      }
      return res.json({ success: true, reviewId: r.insertId });
    });
  } catch (e) {
    console.error('[POST /reviews] error =', e);
    return res.status(500).json({ success: false, message: '서버 오류' });
  }
});

/**
 * (추가) 후기 평균/개수 요약
 * - /reviews/summary/:userKey
 * - :userKey는 id | userid | nickname 모두 허용
 */
router.get('/summary/:userKey', async (req, res) => {
  try {
    const resolved = await toUserid(req.params.userKey);
    if (!resolved) {
      return res.status(404).json({ success: false, message: 'user not found' });
    }
    const sql = `
      SELECT 
        COALESCE(ROUND(AVG(rating), 1), 0) AS avgRating,
        COUNT(*) AS count
      FROM reviews
      WHERE target_id = ?
    `;
    db.query(sql, [resolved], (err, rows) => {
      if (err) return res.status(500).json({ success: false, message: '서버 오류' });
      const row = rows?.[0] || { avgRating: 0, count: 0 };
      res.json({ success: true, avgRating: Number(row.avgRating || 0), count: Number(row.count || 0) });
    });
  } catch (e) {
    console.error('[GET /reviews/summary] err:', e);
    res.status(500).json({ success: false, message: '서버 오류' });
  }
});

module.exports = router;
