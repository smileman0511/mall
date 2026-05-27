// server/routes/email.js
// WHY: 기존 /send, /verify는 그대로 두고, /send-code, /verify-code 만 "추가"

const express = require('express');
const nodemailer = require('nodemailer');
const router = express.Router();

router.use(express.json());
router.use(express.urlencoded({ extended: true }));

// ------------------------------- 공용 유틸 -------------------------------
const codeStorage = {}; // { [email]: '123456' }  // 기존 저장소
function generateCode() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}
function isKkuEmail(email) {
  return typeof email === 'string' && email.trim().toLowerCase().endsWith('@kku.ac.kr');
}
// 추가: 두 도메인 허용
function isUnivEmail(email) {
  return /@(?:kku\.ac\.kr)$/i.test(String(email || '').trim());
}

// 메일러 (환경변수 우선, 개발용 기본값)
const transporter = nodemailer.createTransport({
  service: process.env.MAIL_SERVICE || 'gmail',
  auth: {
    user: process.env.MAIL_USER || 'gadinson00@gmail.com',
    pass: process.env.MAIL_PASS || 'gpok tkdv fook pcoj', // WHY: 개발용 앱비밀번호. 운영은 ENV 사용.
  },
});

/* ----------------------------- 기존 라우트 (수정하지 않음) ----------------------------- */
router.post('/send', async (req, res) => {
  try {
    const raw = req.body?.email || req.body?.E_MAIL || req.body?.userEmail || '';
    const email = String(raw).trim().toLowerCase();

    if (!email) return res.status(400).json({ success: false, message: '이메일을 입력해주세요.' });
    if (!isKkuEmail(email)) {
      return res.status(400).json({ success: false, message: '건국대학교 이메일(@kku.ac.kr)만 사용할 수 있습니다.' });
    }

    const code = generateCode();
    codeStorage[email] = code;

    await transporter.sendMail({
      from: process.env.MAIL_FROM || process.env.MAIL_USER || 'gadinson00@gmail.com',
      to: email,
      subject: '인증번호 전송',
      text: `인증번호는 ${code}입니다.`,
    });

    return res.json({ success: true, message: '인증번호가 이메일로 전송되었습니다.' });
  } catch (error) {
    console.error('[email/send] error:', error?.response?.data || error?.message || error);
    return res.status(500).json({ success: false, message: '메일 전송 중 오류가 발생했습니다.' });
  }
});

router.post('/verify', (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const code = String(req.body?.code || '').trim();

    if (!email || !code) {
      return res.status(400).json({ success: false, message: '이메일과 인증번호를 모두 입력해주세요.' });
    }
    if (!isKkuEmail(email)) {
      return res.status(400).json({ success: false, message: '건국대학교 이메일(@kku.ac.kr)만 사용할 수 있습니다.' });
    }

    const savedCode = codeStorage[email];
    if (!savedCode) return res.status(400).json({ success: false, message: '인증번호를 먼저 요청해주세요.' });
    if (savedCode !== code) return res.status(400).json({ success: false, message: '❌ 인증번호가 일치하지 않습니다.' });

    delete codeStorage[email];
    return res.json({ success: true, message: '✅ 인증번호가 일치합니다.' });
  } catch (e) {
    console.error('[email/verify] error:', e?.message || e);
    return res.status(500).json({ success: false, message: '인증 확인 중 오류가 발생했습니다.' });
  }
});

/* ----------------------------- 추가 라우트 (두 도메인 + TTL + 아이디 조회) ----------------------------- */
const CODE_TTL_MS = Number(process.env.CODE_TTL_MS || 3 * 60 * 1000);
const codeExpireAt = new Map(); // email -> timestamp(ms)

/**
 * POST /email/send-code
 * body: { email }
 * WHY: @kku.ac.kr 허용 + 재전송 제한(TTL)
 */
router.post('/send-code', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) return res.status(400).json({ error: 'email is required' });
    if (!isUnivEmail(email)) return res.status(400).json({ error: 'Only kku.ac.kr allowed' });

    const now = Date.now();
    const remain = Math.max(0, (codeExpireAt.get(email) || 0) - now);
    if (remain > 0) return res.status(429).json({ error: 'Too Many Requests', remainMs: remain });

    const code = generateCode();
    codeStorage[email] = code; // 기존 저장소 재사용
    codeExpireAt.set(email, now + CODE_TTL_MS);

    await transporter.sendMail({
      from: process.env.MAIL_FROM || process.env.MAIL_USER || 'gadinson00@gmail.com',
      to: email,
      subject: '[MALL-EXPO] 아이디 찾기 인증번호',
      text: `인증번호: ${code}\n유효시간: ${Math.floor(CODE_TTL_MS / 60000)}분`,
    });

    return res.json({ ok: true });
  } catch (err) {
    console.error('[email/send-code] error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to send code' });
  }
});

/**
 * POST /email/verify-code
 * body: { email, code }
 * resp: { ok:true, userId?:string }
 * WHY: 인증 성공 시 이메일 소유자의 아이디 반환
 */
router.post('/verify-code', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const code = String(req.body?.code || '').trim();

    if (!email || !code) return res.status(400).json({ error: 'email and code are required' });
    if (!isUnivEmail(email)) return res.status(400).json({ error: 'Only kku.ac.kr allowed' });

    const expireAt = codeExpireAt.get(email) || 0;
    const saved = codeStorage[email];

    if (!saved || Date.now() > expireAt || saved !== code) {
      delete codeStorage[email];
      codeExpireAt.delete(email);
      return res.status(400).json({ error: 'Invalid or expired code' });
    }

    // 일회성 소모
    delete codeStorage[email];
    codeExpireAt.delete(email);

    // (선택) DB에서 이메일 → 아이디 조회 (mysql2/promise 가정)
    let userId;
    try {
      const db = require('../db');
      if (db?.query) {
        const [rows] = await db.query('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
        userId = Array.isArray(rows) && rows.length ? rows[0].id : undefined;
      }
    } catch (e) {
      console.warn('[email/verify-code] DB lookup skipped:', e?.message || e);
    }

    return res.json({ ok: true, userId });
  } catch (err) {
    console.error('[email/verify-code] error:', err?.message || err);
    return res.status(500).json({ error: 'Verification failed' });
  }
});

module.exports = router;
