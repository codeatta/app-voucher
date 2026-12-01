const express = require('express');
const bcrypt = require('bcrypt');
const { query } = require('../config/db');
const { signAuthToken, authenticateToken } = require('../middleware/auth');

const router = express.Router();

/**
 * POST /api/auth/login
 * Mengembalikan JWT token berisi { id, username, role, employee_id } beserta profil user.
 */
router.post('/login', async (req, res, next) => {
  try {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');

    if (!username || !password) {
      return res.status(400).json({
        message: 'Username dan password wajib diisi.',
      });
    }

    const userRes = await query(
      `SELECT u.id, u.username, u.password_hash, u.role, u.employee_id, u.is_active,
              e.full_name, e.nip, e.employment_status, e.department
       FROM users u
       LEFT JOIN employees e ON e.id = u.employee_id
       WHERE LOWER(u.username) = LOWER($1)`,
      [username]
    );

    if (userRes.rows.length === 0) {
      return res.status(401).json({
        message: 'Username atau password salah.',
      });
    }

    const user = userRes.rows[0];
    if (!user.is_active) {
      return res.status(403).json({
        message: 'Akun ini sedang dinonaktifkan. Hubungi Admin HR/Finance.',
      });
    }

    const validPassword = await bcrypt.compare(password, user.password_hash);
    if (!validPassword) {
      return res.status(401).json({
        message: 'Username atau password salah.',
      });
    }

    const token = signAuthToken(user);

    return res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
        employee_id: user.employee_id,
        full_name:
          user.full_name ||
          (user.role === 'HR_FINANCE'
            ? 'Admin HR & Finance'
            : user.role === 'MERCHANT'
            ? 'Kasir Unit Produksi (UPJ)'
            : user.username),
        nip: user.nip || null,
        employment_status: user.employment_status || null,
        department: user.department || null,
      },
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * GET /api/auth/me
 */
router.get('/me', authenticateToken, async (req, res, next) => {
  try {
    const userRes = await query(
      `SELECT u.id, u.username, u.role, u.employee_id, u.is_active,
              e.full_name, e.nip, e.employment_status, e.department
       FROM users u
       LEFT JOIN employees e ON e.id = u.employee_id
       WHERE u.id = $1`,
      [req.user.id]
    );

    if (userRes.rows.length === 0) {
      return res.status(404).json({ message: 'Pengguna tidak ditemukan.' });
    }

    const user = userRes.rows[0];
    return res.json({
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
        employee_id: user.employee_id,
        full_name:
          user.full_name ||
          (user.role === 'HR_FINANCE'
            ? 'Admin HR & Finance'
            : user.role === 'MERCHANT'
            ? 'Kasir Unit Produksi (UPJ)'
            : user.username),
        nip: user.nip || null,
        employment_status: user.employment_status || null,
        department: user.department || null,
      },
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
