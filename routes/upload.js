// server/routes/upload.js — HEIC 허용 + 파일명 기반 fallback 허용 추가
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const router = express.Router();

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname || '.jpg').toLowerCase() || '.jpg';
        const name = `img_${Date.now()}_${Math.round(Math.random() * 1e6)}${ext}`;
        cb(null, name);
    },
});

const upload = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
        // why: iOS HEIC / 일부 단말 application/octet-stream 대응
        const mime = file.mimetype || '';
        const okMime = /image\/(jpeg|png|gif|webp|bmp|svg|heic|heif)/i.test(mime);
        const okByName = /\.(jpg|jpeg|png|gif|webp|bmp|svg|heic|heif)$/i.test(file.originalname || '');
        if (okMime || okByName) return cb(null, true);
        return cb(new Error('이미지 파일만 허용'));
    },
});

router.post('/', upload.single('file'), (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'file is required' });
    const url = `${req.protocol}://${req.get('host')}/uploads/${req.file.filename}`;
    res.json({ url });
});

module.exports = router;
