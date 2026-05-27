// routes/auth.js
const express = require('express');
const router = express.Router();
const db = require('../db'); // 기존과 동일 경로 사용

/** 회원가입: 중복 사전 체크 + 친절한 409 메시지 */
router.post('/signup', (req, res) => {
  const { nickname, email, userid, password } = req.body;
  if (!nickname || !email || !userid || !password) {
    return res
      .status(400)
      .json({ success: false, message: '모든 항목을 입력해주세요.' });
  }

  const checkSql = `
    SELECT nickname, email, userid
    FROM users
    WHERE nickname = ? OR email = ? OR userid = ?
    LIMIT 5
  `;
  db.query(checkSql, [nickname, email, userid], (err, rows) => {
    if (err) {
      console.error('중복 체크 오류:', err);
      return res
        .status(500)
        .json({ success: false, message: '서버 오류가 발생했습니다.' });
    }

    const used = [];
    rows.forEach((r) => {
      if (r.nickname === nickname) used.push('닉네임');
      if (r.email === email) used.push('이메일');
      if (r.userid === userid) used.push('아이디');
    });
    if (used.length) {
      return res
        .status(409)
        .json({ success: false, message: `${used.join(', ')}(이)가 이미 사용 중입니다.` });
    }

    const insertSql = `INSERT INTO users (nickname, email, userid, password) VALUES (?, ?, ?, ?)`;
    db.query(insertSql, [nickname, email, userid, password], (err2) => {
      if (err2) {
        // 경쟁 상태 등으로 INSERT 단계에서 중복이 터진 경우
        if (err2.code === 'ER_DUP_ENTRY') {
          const msg =
            err2.sqlMessage?.includes('uq_users_nickname') ? '닉네임이 이미 사용 중입니다.' :
              err2.sqlMessage?.includes('users.email') ? '이메일이 이미 사용 중입니다.' :
                err2.sqlMessage?.includes('users.userid') ? '아이디가 이미 사용 중입니다.' :
                  '중복된 값이 있습니다.';
          return res.status(409).json({ success: false, message: msg });
        }
        console.error('회원가입 오류:', err2);
        return res
          .status(500)
          .json({ success: false, message: '회원가입에 실패했습니다.' });
      }
      return res.json({ success: true, message: '회원가입이 완료되었습니다!' });
    });
  });
});

/** 로그인(이메일 또는 아이디 + 비밀번호) — 정규화 비교 */
router.post('/login', (req, res) => {
  const raw = String(req.body?.email || '');      // 화면엔 email 입력칸: 아이디/이메일 둘 다 허용
  const password = String(req.body?.password || '');

  if (!raw || !password) {
    return res
      .status(400)
      .json({ success: false, message: '이메일 또는 아이디와 비밀번호를 입력해주세요.' });
  }

  const idOrEmail = raw.trim().toLowerCase();

  // 진단 로그(필요 없으면 지워도 됨)
  console.log('[login] in =', { raw, idOrEmail, hasPw: !!password });

  const sql = `
    SELECT id, nickname, email, userid
    FROM users
    WHERE (LOWER(TRIM(email)) = ? OR LOWER(TRIM(userid)) = ?)
      AND password = ?
    LIMIT 1
  `;

  db.query(sql, [idOrEmail, idOrEmail, password], (err, rows) => {
    if (err) {
      console.error('로그인 오류:', err);
      return res
        .status(500)
        .json({ success: false, message: '로그인 처리 중 오류가 발생했습니다.' });
    }

    if (rows && rows.length > 0) {
      const u = rows[0];
      return res.json({
        success: true,
        message: '로그인 성공',
        user: {
          id: u.id,
          nickname: u.nickname,
          email: u.email,
          userid: u.userid,
        },
      });
    }
    return res
      .status(401)
      .json({ success: false, message: '아이디 또는 비밀번호가 일치하지 않습니다.' });
  });
});

/** 아이디 중복 확인 — 기존 로직 유지 */
router.post('/check-userid', (req, res) => {
  const { userid } = req.body;
  if (!userid) {
    return res
      .status(400)
      .json({ success: false, message: '아이디를 입력해주세요.' });
  }

  const sql = `SELECT * FROM users WHERE userid = ?`;
  db.query(sql, [userid], (err, results) => {
    if (err) {
      console.error('아이디 중복확인 오류:', err);
      return res
        .status(500)
        .json({ success: false, message: '서버 오류가 발생했습니다.' });
    }

    if (results.length > 0) {
      return res.json({ success: false, message: '이미 존재하는 아이디입니다.' });
    }
    return res.json({ success: true, message: '사용 가능한 아이디입니다.' });
  });
});

router.post('/find-userid', (req, res) => {
  const raw = req.body?.email;
  if (!raw) {
    return res
      .status(400)
      .json({ success: false, message: '이메일을 입력해주세요.' });
  }

  const email = String(raw).trim().toLowerCase();

  // ✅ 진단 로그 (요청 값 확인)
  console.log('[find-userid] req.email =', email);

  // ✅ 진단 로그 (현재 접속 DB/호스트 확인)
  db.query('SELECT DATABASE() AS db, @@hostname AS host', (e, info) => {
    if (e) {
      console.warn('[find-userid] DB info query error:', e.code || e.message || e);
    } else if (info && info[0]) {
      console.log('[find-userid] DB =', info[0].db, 'HOST =', info[0].host);
    } else {
      console.log('[find-userid] DB info not available');
    }
  });

const sql = `SELECT userid FROM users WHERE LOWER(TRIM(email)) = ? LIMIT 1`;
  // ✅ 진단 로그 (실제 파라미터)
  console.log('[find-userid] SQL params =', [email]);

  db.query(sql, [email], (err, rows) => {
    if (err) {
      console.error('아이디 찾기 오류:', err);
      return res
        .status(500)
        .json({ success: false, message: '서버 오류가 발생했습니다.' });
    }

    // ✅ 진단 로그 (조회 결과 건수)
    console.log('[find-userid] rows.length =', rows && rows.length);

    if (!rows || rows.length === 0) {
      return res.json({
        success: false,
        message: '등록되지 않은 이메일입니다.',
      });
    }

    return res.json({
      success: true,
      userId: rows[0].userid,
    });
  });
});

/** ✅ 추가: 비밀번호 재설정
 *  body: { userid, email, password }
 *  resp: { success: true } | { success: false, message }
 *  WHY: 이메일 인증은 /email/verify로 완료된 상태에서만 UI가 호출하도록 제한.
 */
// ✅ /reset-password — 정규화 비교 버전 (diff 마커 제거한 최종본)
router.post('/reset-password', (req, res) => {
  const userid = String(req.body?.userid || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!userid || !email || !password) {
    return res.status(400).json({ success: false, message: '모든 항목을 입력해주세요.' });
  }

  const sqlFind = `
    SELECT id
    FROM users
    WHERE LOWER(TRIM(userid)) = LOWER(TRIM(?))
      AND LOWER(TRIM(email))  = LOWER(TRIM(?))
    LIMIT 1
  `;
  db.query(sqlFind, [userid, email], (e, rows) => {
    if (e) {
      console.error('[reset-password] lookup error:', e);
      return res.status(500).json({ success: false, message: '서버 오류가 발생했습니다.' });
    }
    if (!rows || rows.length === 0) {
      return res.status(404).json({ success: false, message: '아이디와 이메일이 일치하지 않습니다.' });
    }

    const userId = rows[0].id;
    const sqlUpdate = `UPDATE users SET password = ? WHERE id = ?`;
    db.query(sqlUpdate, [password, userId], (e2) => {
      if (e2) {
        console.error('[reset-password] update error:', e2);
        return res.status(500).json({ success: false, message: '비밀번호 재설정에 실패했습니다.' });
      }
      return res.json({ success: true, message: '비밀번호가 재설정되었습니다.' });
    });
  });
});




module.exports = router;
