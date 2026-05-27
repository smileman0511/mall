// routes/report.js
// 신고 라우터: report 테이블 INSERT + 간단 조회
const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');

// ⚠️ 너의 DB 모듈 경로에 맞춰 수정
//   - 예) const db = require('../db');  // db.query(sql, params, cb) 콜백 스타일
const db = require('../db');

// 공통: Bearer 토큰에서 userid 추출(선택적)
function getUseridFromToken(req) {
  try {
    const auth = req.headers?.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!token) return null;
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'secret');
    // 프로젝트에서 토큰에 어떤 필드를 넣는지에 맞게 조정(예: decoded.userid / decoded.id / decoded.userId)
    return decoded?.userid || decoded?.userId || null;
  } catch {
    return null;
  }
}

// ----------------------------------------------------------------------------
// [POST] /reports  - 신고 생성 (report 테이블에 INSERT)
// body: { reporterId, targetUserId, reason }
// ----------------------------------------------------------------------------
router.post('/', (req, res) => {
  let { reporterId, targetUserId, reason } = req.body || {};
  reporterId = (reporterId || '').trim();
  targetUserId = (targetUserId || '').trim();
  reason = (reason || '').trim();

  // 토큰이 있으면 reporterId를 토큰값으로 강제(보안 강화)
  const tokenUserid = getUseridFromToken(req);
  if (tokenUserid) reporterId = tokenUserid;

  if (!reporterId || !targetUserId || !reason) {
    return res
      .status(400)
      .json({ success: false, message: 'reporterId, targetUserId, reason은 필수입니다.' });
  }

  // 동일 당사자 신고 방지(원하면 해제)
  // if (reporterId === targetUserId) {
  //   return res.status(400).json({ success: false, message: '자기 자신을 신고할 수 없습니다.' });
  // }

  const sql = `
    INSERT INTO report (reporter_id, report_user_id, reason)
    VALUES (?, ?, ?)
  `;
  db.query(sql, [reporterId, targetUserId, reason], (err, result) => {
    if (err) {
      console.error('[POST /reports] insert error:', err);
      return res.status(500).json({ success: false, message: '신고 저장 실패' });
    }
    return res.json({ success: true, id: result.insertId });
  });
});

// ----------------------------------------------------------------------------
// [GET] /reports  - 간단 목록 조회 (관리자 화면/모달에서 사용 가능)
// query: ?reporter=userid&target=userid&limit=100
// 응답 키를 프론트에 맞게 alias: id, title, content, created_at, reporter, target
// ----------------------------------------------------------------------------
router.get('/', (req, res) => {
  const { reporter, target } = req.query;
  const limit = Math.max(1, Math.min(1000, Number(req.query.limit) || 100));

  const where = [];
  const params = [];

  if (reporter) {
    where.push('reporter_id = ?');
    params.push(String(reporter));
  }
  if (target) {
    where.push('report_user_id = ?');
    params.push(String(target));
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const sql = `
    SELECT
      report_id      AS id,
      reason         AS title,       -- 단일 텍스트이므로 title/content 동일 매핑
      reason         AS content,
      report_time    AS created_at,
      reporter_id    AS reporter,
      report_user_id AS target
    FROM report
    ${whereSql}
    ORDER BY report_time DESC
    LIMIT ?
  `;
  db.query(sql, [...params, limit], (err, rows) => {
    if (err) {
      console.error('[GET /reports] list error:', err);
      return res.status(500).json({ success: false, message: '신고 목록 조회 실패' });
    }
    return res.json({ success: true, reports: rows });
  });
});

// (선택) 상세 조회가 필요하면 주석 해제
// router.get('/:id', (req, res) => {
//   const sql = `SELECT report_id AS id, reason AS content, report_time AS created_at, reporter_id AS reporter, report_user_id AS target
//                FROM report WHERE report_id = ?`;
//   db.query(sql, [req.params.id], (err, rows) => {
//     if (err) return res.status(500).json({ success: false, message: '상세 조회 실패' });
//     if (!rows[0]) return res.status(404).json({ success: false, message: '존재하지 않는 신고' });
//     const row = rows[0];
//     // title은 content 첫 줄 등으로 파생할 수도 있음
//     row.title = row.content;
//     return res.json({ success: true, report: row });
//   });
// });

module.exports = router;
