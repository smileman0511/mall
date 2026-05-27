// server/routes/product.js
// Requirements:
//  - MySQL connection or pool exported from ../db (mysql or mysql2)
//  - /uploads static must be served by app.js: app.use('/uploads', express.static(path.join(__dirname,'../uploads')))
//  - DB has tables: product, product_image

const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const db = require('../db');

const router = express.Router();

// ===== Upload folder =====
const UPLOAD_DIR = path.join(__dirname, '../uploads');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// ===== Multer setup (max 3 images) =====
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '.jpg');
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`);
  },
});
const fileFilter = (req, file, cb) => {
  if (/^image\//.test(file.mimetype)) cb(null, true);
  else cb(new Error('이미지 파일만 업로드할 수 있습니다.'));
};
const upload = multer({
  storage,
  fileFilter,
  limits: { files: 3, fileSize: 10 * 1024 * 1024 }, // 10MB/each, max 3 files
});

// ===== tiny SQL promise helpers =====
function getConn() {
  if (typeof db.getConnection === 'function') {
    return new Promise((resolve, reject) =>
      db.getConnection((e, c) => (e ? reject(e) : resolve(c)))
    );
  }
  return Promise.resolve(db);
}
function query(conn, sql, params = []) {
  return new Promise((resolve, reject) => {
    conn.query(sql, params, (err, results) => (err ? reject(err) : resolve(results)));
  });
}
function begin(conn) { return new Promise((res, rej) => conn.beginTransaction((e) => (e ? rej(e) : res()))); }
function commit(conn) { return new Promise((res, rej) => conn.commit((e) => (e ? rej(e) : res()))); }
function rollback(conn) { return new Promise((res) => { try { conn.rollback(() => res()); } catch { res(); } }); }
function release(conn) { try { conn.release && conn.release(); } catch { } }

const BASE_URL = process.env.SERVER_URL || 'http://localhost:5000';
const toWebPath = (filename) => `${BASE_URL}/uploads/${filename}`;

// ---------------------------------------------------------
// POST /register — 상품 등록 (최대 3장 저장)
// body(form-data): seller_id, title, description, category, price, quantity, is_auction ('0'|'1'), images[] (files)
// ---------------------------------------------------------
router.post('/register', upload.array('images', 3), async (req, res) => {
  const { seller_id, title, description, category } = req.body;
  const price = Number(req.body.price);
  const quantity = Number(req.body.quantity);
  const is_auction = String(req.body.is_auction || '0') === '1' ? 1 : 0;

  if (!seller_id || !title || !description || !category || Number.isNaN(price) || Number.isNaN(quantity)) {
    return res.status(400).json({ success: false, message: '필수 항목 누락' });
  }

  const fileList = Array.isArray(req.files) ? req.files : [];
  const legacy = [req.body.image, req.body.image2, req.body.image3].filter(Boolean);

  const uploaded = fileList.map((f) => toWebPath(f.filename));
  const combined = [...uploaded, ...legacy].filter(Boolean).slice(0, 3);
  if (combined.length === 0) {
    return res.status(400).json({ success: false, message: '이미지(최소 1장)는 필수입니다.' });
  }

  let conn;
  try {
    conn = await getConn();
    await begin(conn);

    const insertProductSql = `
      INSERT INTO product
        (title, description, category, price, quantity, status, is_auction, created_at, seller_id, image)
      VALUES
        (?, ?, ?, ?, ?, '판매중', ?, NOW(), ?, ?)
    `;
    const firstImage = combined[0] || null;
    const r = await query(conn, insertProductSql, [
      title,
      description,
      category,
      price,
      quantity,
      is_auction,
      seller_id,
      firstImage,
    ]);
    const product_id = r.insertId;

    const values = combined.map((url, i) => [product_id, url, i]);
    await new Promise((resolve, reject) => {
      conn.query(
        'INSERT INTO product_image (product_id, image_url, sort_order) VALUES ?',
        [values],
        (err) => (err ? reject(err) : resolve())
      );
    });

    await commit(conn);
    return res.json({ success: true, product_id });
  } catch (e) {
    console.error('상품 등록 실패:', e);
    if (conn) await rollback(conn);
    return res.status(500).json({ success: false, message: 'DB 오류' });
  } finally {
    if (conn) release(conn);
  }
});

// ---------------------------------------------------------
// GET /detail/:id — 상품 상세 (images[] 포함)
// ---------------------------------------------------------
router.get('/detail/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!id) return res.status(400).json({ success: false, message: '잘못된 요청' });

  let conn;
  try {
    conn = await getConn();
    const rows = await query(conn, `SELECT * FROM product WHERE product_id = ? LIMIT 1`, [id]);
    if (!rows || rows.length === 0)
      return res.status(404).json({ success: false, message: '상품을 찾을 수 없습니다.' });
    const product = rows[0];

    const imgs = await query(
      conn,
      `SELECT image_url FROM product_image WHERE product_id = ? ORDER BY sort_order ASC, id ASC`,
      [id]
    );
    const images = imgs.map((r) => r.image_url);

    return res.json({ success: true, product: { ...product, images } });
  } catch (e) {
    console.error('상세 조회 실패:', e);
    return res.status(500).json({ success: false, message: 'DB 오류' });
  } finally {
    if (conn) release(conn);
  }
});

// ---------------------------------------------------------
// 호환: GET /:id — 단건 조회
// ---------------------------------------------------------
router.get('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!id) return res.status(400).json({ success: false, message: '잘못된 요청' });

  let conn;
  try {
    conn = await getConn();
    const rows = await query(conn, `SELECT * FROM product WHERE product_id = ? LIMIT 1`, [id]);
    if (!rows || rows.length === 0)
      return res.status(404).json({ success: false, message: '상품을 찾을 수 없습니다.' });
    const product = rows[0];

    const imgs = await query(
      conn,
      `SELECT image_url FROM product_image WHERE product_id = ? ORDER BY sort_order ASC, id ASC`,
      [id]
    );
    const images = imgs.map((r) => r.image_url);

    return res.json({ success: true, product: { ...product, images } });
  } catch (e) {
    console.error('단건 조회 실패:', e);
    return res.status(500).json({ success: false, message: 'DB 오류' });
  } finally {
    if (conn) release(conn);
  }
});

// ---------------------------------------------------------
// GET /search — 상품 목록/검색
// ---------------------------------------------------------
router.get('/search', (req, res) => {
  const keyword = String(req.query.keyword || '').trim();
  const base = `
    SELECT product_id, title, description, category, price, quantity, status, image, created_at, is_auction
    FROM product`;

  let sql, params;
  if (keyword) {
    const like = `%${keyword}%`;
    sql = base + ` WHERE title LIKE ? OR description LIKE ? OR category LIKE ? ORDER BY product_id DESC`;
    params = [like, like, like];
  } else {
    sql = base + ` ORDER BY product_id DESC`;
    params = [];
  }

  db.query(sql, params, (err, rows) => {
    if (err) {
      console.error('상품 검색 실패:', err);
      return res.status(500).json({ success: false, message: 'DB 오류' });
    }
    res.json(rows);
  });
});

// ---------------------------------------------------------
// GET /category/:category — 카테고리별 상품 조회
// ---------------------------------------------------------
router.get('/category/:category', (req, res) => {
  const { category } = req.params;
  const sql = `
    SELECT product_id, title, price, image, is_auction
    FROM product
    WHERE category = ? AND status = '판매중'
    ORDER BY product_id DESC`;
  db.query(sql, [category], (err, rows) => {
    if (err) {
      console.error('카테고리 조회 실패:', err);
      return res.status(500).json({ success: false, message: 'DB 오류' });
    }
    res.json({ success: true, products: rows });
  });
});

// ---------------------------------------------------------
// DELETE /:id — 상품 삭제
// ---------------------------------------------------------
router.delete('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!id) return res.status(400).json({ success: false, message: '잘못된 요청' });

  let conn;
  try {
    conn = await getConn();
    await begin(conn);

    // 이미지 URL 목록 확보 (파일 삭제 용도)
    const images = await query(
      conn,
      `SELECT image_url FROM product_image WHERE product_id = ?`,
      [id]
    );

    // product_image 삭제
    await query(conn, `DELETE FROM product_image WHERE product_id = ?`, [id]);

    // product 삭제
    const r = await query(conn, `DELETE FROM product WHERE product_id = ?`, [id]);

    await commit(conn);

    if (r.affectedRows === 0) {
      return res.status(404).json({ success: false, message: '상품을 찾을 수 없습니다.' });
    }

    // 물리 파일 삭제 (best-effort)
    for (const row of images) {
      const url = String(row.image_url || '');
      const seg = url.split('/uploads/')[1];
      if (seg) {
        const filePath = path.join(UPLOAD_DIR, seg);
        fs.unlink(filePath, () => { /* ignore errors */ });
      }
    }

    return res.json({ success: true });
  } catch (e) {
    console.error('상품 삭제 실패:', e);
    if (conn) await rollback(conn);
    return res.status(500).json({ success: false, message: 'DB 오류' });
  } finally {
    if (conn) release(conn);
  }
});

// ---------------------------------------------------------
// PUT /:id — 상품 수정 (텍스트 필드 + 이미지 교체 지원)
// body(form-data): title, description, category, price, quantity, is_auction ('0'|'1'), images[] (optional)
// ---------------------------------------------------------
router.put('/:id', upload.array('images', 3), async (req, res) => {
  const id = Number(req.params.id);
  if (!id) return res.status(400).json({ success: false, message: '잘못된 요청' });

  const fields = ['title', 'description', 'category', 'price', 'quantity', 'is_auction'];
  const updates = [];
  const params = [];
  for (const f of fields) {
    if (req.body[f] !== undefined) {
      if (f === 'price' || f === 'quantity') {
        updates.push(`${f} = ?`);
        params.push(Number(req.body[f]));
      } else if (f === 'is_auction') {
        updates.push(`${f} = ?`);
        params.push(String(req.body[f]) === '1' ? 1 : 0);
      } else {
        updates.push(`${f} = ?`);
        params.push(req.body[f]);
      }
    }
  }

  const hasFiles = Array.isArray(req.files) && req.files.length > 0;
  let conn;
  try {
    conn = await getConn();
    await begin(conn);

    // 텍스트 필드 업데이트
    if (updates.length > 0) {
      const sql = `UPDATE product SET ${updates.join(', ')} WHERE product_id = ?`;
      await query(conn, sql, [...params, id]);
    }

    // 이미지 교체: 파일이 올라온 경우 교체
    if (hasFiles) {
      // 기존 이미지 DB 목록 및 파일 경로
      const olds = await query(conn, `SELECT image_url FROM product_image WHERE product_id = ?`, [id]);

      // DB 삭제
      await query(conn, `DELETE FROM product_image WHERE product_id = ?`, [id]);

      // 새 파일 업로드 경로
      const uploaded = req.files.map((f) => toWebPath(f.filename));
      const values = uploaded.map((url, i) => [id, url, i]);
      await new Promise((resolve, reject) => {
        conn.query(
          'INSERT INTO product_image (product_id, image_url, sort_order) VALUES ?',
          [values],
          (err) => (err ? reject(err) : resolve())
        );
      });

      // product.image 대표 이미지 갱신
      await query(conn, `UPDATE product SET image = ? WHERE product_id = ?`, [uploaded[0] || null, id]);

      // 물리 파일 삭제 (best-effort)
      for (const row of olds) {
        const url = String(row.image_url || '');
        const seg = url.split('/uploads/')[1];
        if (seg) {
          const filePath = path.join(UPLOAD_DIR, seg);
          fs.unlink(filePath, () => { /* ignore errors */ });
        }
      }
    }

    await commit(conn);
    return res.json({ success: true });
  } catch (e) {
    console.error('상품 수정 실패:', e);
    if (conn) await rollback(conn);
    return res.status(500).json({ success: false, message: 'DB 오류' });
  } finally {
    if (conn) release(conn);
  }
});

module.exports = router;
