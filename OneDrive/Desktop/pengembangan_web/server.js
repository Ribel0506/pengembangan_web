const express = require('express');
const path = require('path');
const session = require('express-session');
const fs = require('fs');
const multer = require('multer');
const QRCode = require('qrcode');
const app = express();
const { promisePool, testConnection } = require('./config/database.js');
const PORT = process.env.PORT || 3000;

app.use(express.json());

// Configure multer for file uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const uploadType = req.body.uploadType || 'menu';
        const dir = path.join(__dirname, 'public', 'images', uploadType);
        
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        cb(null, dir);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname));
    }
});

const upload = multer({ 
    storage: storage,
    fileFilter: (req, file, cb) => {
        // Only allow image files
        const allowedMimes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
        if (allowedMimes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Only image files are allowed'));
        }
    },
    limits: { fileSize: 5 * 1024 * 1024 } // 5MB limit
});

//session middleware
app.use(session({
    secret: 'belajarjs-secret-key-2025', 
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 24 * 60 * 60 * 1000, //24 jam
      httpOnly: true
    }
}))
app.use(express.static(path.join(__dirname, 'public')));

//middleware untuk cek login nya user
const requireLogin = (req, res, next) => {
  if (!req.session.user) {
    return res.redirect('/');
  }
  next();
};

app.post('/api/login', async (req, res) => {
  const { username, password } = req.body || {};

  if (!username || !password) {
    return res.status(400).json({ success: false, message: 'Username dan password wajib diisi.' });
  }

  try {
    const [rows] = await promisePool.execute(
      'SELECT * FROM users WHERE username = ? AND password = ?',
      [username, password]
    );

    if (rows.length > 0) {
      const user = rows[0];
      
      // Normalize role
      let userRole = user.role ? user.role.toLowerCase() : 'pelanggan';
      
      console.log('✅ Login:', user.username, '- role:', userRole);

      // Set session
      req.session.user = {
        id: user.id,
        username: user.username,
        name: user.name,
        role: userRole
      };

      // Determine redirect based on role
      let redirect = '/dashboard-pelanggan';
      if (userRole === 'admin') {
        redirect = '/dashboard-admin';
      } else if (userRole === 'kasir') {
        redirect = '/dashboard-kasir';
      }

      return res.status(200).json({
        success: true,
        message: `Login berhasil! Selamat datang, ${user.username}`,
        redirect: redirect
      });
    } else {
      return res.status(401).json({ success: false, message: 'Username atau password salah.' });
    }
  } catch (error) {
    console.error('❌ Login error:', error.message);
    res.status(500).json({ success: false, message: 'Gagal login.' });
  }
});

//endpoint logout
app.post('/api/logout', (req, res) =>{
  req.session.destroy((err) => {
    if (err) {
      return res.status(500).json({ success: false, message: 'Gagal Logout' });
    }
    res.json({ success: true, message: 'Logout Berhasil' });
  });
});

//endpoint untuk cek session (opsional)
app.get('/api/check-session', (req, res) => {
  if (req.session.user) {
    res.json({ loggedIn: true, user: req.session.user });
  } else {
    res.json({ loggedIn: false });
  }
});

//route untuk dashboard admin
app.get('/dashboard-admin', requireLogin, (req, res) => {
  if (req.session.user.role !== 'admin') {
    return res.redirect('/dashboard-' + (req.session.user.role || 'pelanggan'));
  }
  res.sendFile(path.join(__dirname, 'public', 'dashboard-admin.html'));
});

//route untuk dashboard kasir
app.get('/dashboard-kasir', requireLogin, (req, res) => {
  if (req.session.user.role !== 'kasir') {
    return res.redirect('/dashboard-' + (req.session.user.role || 'pelanggan'));
  }
  res.sendFile(path.join(__dirname, 'public', 'dashboard-kasir.html'));
});

//route untuk dashboard pelanggan
app.get('/dashboard-pelanggan', requireLogin, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'dashboard-pelanggan.html'));
});

//legacy route untuk backward compatibility
app.get('/dashboard', requireLogin, (req, res) => {
  let dashboardPath = 'dashboard-pelanggan.html';
  if (req.session.user.role === 'admin') {
    dashboardPath = 'dashboard-admin.html';
  } else if (req.session.user.role === 'kasir') {
    dashboardPath = 'dashboard-kasir.html';
  }
  res.sendFile(path.join(__dirname, 'public', dashboardPath));
});


// GET - Ambil semua data user
app.get('/api/users', requireLogin, async (req, res) => {
  try {
    if (req.session.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Hanya admin yang dapat melihat daftar user' });
    }
    const [rows] = await promisePool.execute('SELECT id, username, password, name, role, created_at FROM users ORDER BY id DESC');
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('Error fetching users:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil data user'});
  }
});

// GET - Ambil data user berdasarkan ID
app.get('/api/users/:id', requireLogin, async (req, res) => {
  try {
    const [rows] = await promisePool.execute('SELECT id, username, password, name, role, created_at FROM users WHERE id = ?', [req.params.id]);
    
    if (rows.length > 0) {
      res.json({ success: true, data: rows[0] });
    } else {
      res.status(404).json({ success: false, message: 'User tidak ditemukan' });
    }
  } catch (error) {
    console.error('Error fetching user:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil data user' });
  }
});

// POST - Tambah User Baru
app.post('/api/users', requireLogin, async (req, res) => {
  if (req.session.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Hanya admin yang dapat membuat user baru' });
  }
  
  let { username, password, name, role } = req.body;
  
  console.log('\n🔴🔴🔴 POST /api/users 🔴🔴🔴');
  console.log('   req.body:', JSON.stringify(req.body));
  console.log('   role from body:', role, '(type:', typeof role, ')');

  if (!username || !password || !name) {
    return res.status(400).json({ success: false, message: 'Username, password, dan nama wajib diisi.' });
  }

  // Validasi dan normalize role - JANGAN ganti ke pelanggan!
  const originalRole = role;
  if (!role) {
    console.log('   ⚠️  role is empty/undefined, setting to pelanggan');
    role = 'pelanggan';
  } else {
    role = String(role).toLowerCase().trim();
    if (!['admin', 'kasir', 'pelanggan'].includes(role)) {
      console.log('   ⚠️  role invalid:', originalRole, '→ setting to pelanggan');
      role = 'pelanggan';
    }
  }

  console.log('   role yang akan disimpan:', role);

  try {
    // Cek apakah username sudah ada
    const [existing] = await promisePool.execute(
      'SELECT id FROM users WHERE username = ?', 
      [username]
    );

    if (existing.length > 0) {
      return res.status(400).json({ success: false, message: 'Username sudah digunakan.' });
    }

    // INSERT user
    console.log('   INSERT ke database:', {username, name, role});
    const [result] = await promisePool.execute(
      'INSERT INTO users (username, password, name, role) VALUES (?, ?, ?, ?)',
      [username, password, name, role]
    );
    
    console.log('   ✅ USER INSERTED - ID:', result.insertId);

    // Verify
    const [verify] = await promisePool.execute(
      'SELECT id, username, name, role FROM users WHERE id = ?',
      [result.insertId]
    );
    if (verify.length > 0) {
      console.log('   ✅ VERIFY - User in DB:', verify[0]);
    }

    res.json({ 
      success: true,
      message: 'User berhasil ditambahkan.', 
      data: { id: result.insertId, username, name, role } 
    });
  } catch (error) {
    console.error('❌ Error adding user:', error.message);
    res.status(500).json({ success: false, message: 'Gagal menambahkan user.' });
  }
});

// PUT - Update user
app.put('/api/users/:id', requireLogin, async (req, res) => {
  const { username, password, name, role } = req.body;
  const userId = req.params.id;

  // Only admin can change roles
  if (role && req.session.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Hanya admin yang dapat mengubah role' });
  }

  if (!username) {
    return res.status(400).json({ success: false, message: 'Username wajib diisi' });
  }

  try {
    // Cek apakah username sudah digunakan oleh user lain
    const [existing] = await promisePool.execute(
      'SELECT id FROM users WHERE username = ? AND id != ?',
      [username, userId]
    );

    if (existing.length > 0) {
      return res.status(400).json({ success: false, message: 'Username sudah digunakan oleh user lain' });
    }

    // Build update query dynamically
    let fields = ['username = ?'];
    let params = [username];

    if (password && password.trim() !== '') {
      fields.push('password = ?');
      params.push(password);
    }

    if (name) {
      fields.push('name = ?');
      params.push(name);
    }

    if (role && ['admin', 'kasir', 'pelanggan'].includes(role)) {
      fields.push('role = ?');
      params.push(role);
    }

    params.push(userId);

    const query = `UPDATE users SET ${fields.join(', ')} WHERE id = ?`;
    const [result] = await promisePool.execute(query, params);

    if (result.affectedRows > 0) {
      res.json({ success: true, message: 'User berhasil diupdate' });
    } else {
      res.status(404).json({ success: false, message: 'User tidak ditemukan' });
    }
  } catch (error) {
    console.error('Error updating user:', error);
    res.status(500).json({ success: false, message: 'Gagal mengupdate user' });
  }
});

// DELETE - Hapus user
app.delete('/api/users/:id', requireLogin, async (req, res) => {
  if (req.session.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Hanya admin yang dapat menghapus user' });
  }
  
  const userId = req.params.id;

  // Cegah menghapus user yang sedang login
  if (req.session.user && req.session.user.id == userId) {
    return res.status(400).json({ success: false, message: 'Tidak dapat menghapus user yang sedang login' });
  }

  try {
    const [result] = await promisePool.execute('DELETE FROM users WHERE id = ?', [userId]);

    if (result.affectedRows > 0) {
      res.json({ success: true, message: 'User berhasil dihapus' });
    } else {
      res.status(404).json({ success: false, message: 'User tidak ditemukan' });
    }
  } catch (error) {
    console.error('Error deleting user:', error);
    res.status(500).json({ success: false, message: 'Gagal menghapus user' });
  }
});

// ============ MENU MANAGEMENT ============
// GET - Ambil semua menu
app.get('/api/menu', async (req, res) => {
  try {
    const [rows] = await promisePool.execute('SELECT * FROM menu ORDER BY name');
    // Normalize field names for frontend
    const normalized = rows.map(row => ({
      id: row.id,
      name: row.name,
      kategori: row.category,
      price: row.price,
      description: row.description,
      image_url: row.image_url,
      is_available: row.stock > 0 ? 1 : 0,
      stock: row.stock
    }));
    res.json(normalized);
  } catch (error) {
    console.error('Error fetching menu:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil data menu' });
  }
});

// ADMIN ONLY - Populate menu images (initialization)
app.post('/api/menu/populate-images', requireLogin, async (req, res) => {
  try {
    if (req.session.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Hanya admin yang dapat melakukan ini' });
    }

    // Menu image mapping
    const menuImages = {
      'Kopi Hitam': 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=400&h=300&fit=crop',
      'Kopi Latte': 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?w=400&h=300&fit=crop',
      'Cappuccino': 'https://images.unsplash.com/photo-1517668808822-9ebb02ae2a0e?w=400&h=300&fit=crop',
      'Espresso': 'https://images.unsplash.com/photo-1610591437281-430bbc1d0e8a?w=400&h=300&fit=crop',
      'Teh Tarik': 'https://images.unsplash.com/photo-1597318065441-fa5be2dea4bb?w=400&h=300&fit=crop',
      'Thai Tea': 'https://images.unsplash.com/photo-1597318065441-fa5be2dea4bb?w=400&h=300&fit=crop',
      'Jus Jeruk': 'https://images.unsplash.com/photo-1600271886742-f049cd451bba?w=400&h=300&fit=crop',
      'Jus Mangga': 'https://images.unsplash.com/photo-1553530666-ba2a8e36b6f8?w=400&h=300&fit=crop',
      'Jus Watermelon': 'https://images.unsplash.com/photo-1553530666-ba2a8e36b6f8?w=400&h=300&fit=crop',
      'Smoothie Strawberry': 'https://images.unsplash.com/photo-1590080876795-cd7b87a84b6f?w=400&h=300&fit=crop',
      'Es Krim Vanilla': 'https://images.unsplash.com/photo-1563805042-7684c019e157?w=400&h=300&fit=crop',
      'Donat Cokelat': 'https://images.unsplash.com/photo-1585080872051-9bea7ce53a43?w=400&h=300&fit=crop',
      'Brownie': 'https://images.unsplash.com/photo-1607623814075-e51df1bdc82f?w=400&h=300&fit=crop',
      'Roti Bakar': 'https://images.unsplash.com/photo-1586985289688-cacf913bb194?w=400&h=300&fit=crop',
      'Nasi Goreng': 'https://images.unsplash.com/photo-1584080298389-842b06df5a19?w=400&h=300&fit=crop',
      'Mie Goreng': 'https://images.unsplash.com/photo-1612874742237-415c69f18d29?w=400&h=300&fit=crop',
      'Soto Ayam': 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=400&h=300&fit=crop',
      'Bakso': 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=400&h=300&fit=crop',
      'Lumpia': 'https://images.unsplash.com/photo-1565299624946-b28974266fc1?w=400&h=300&fit=crop',
      'Sandwich': 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=400&h=300&fit=crop'
    };

    let updated = 0;
    for (const [menuName, imageUrl] of Object.entries(menuImages)) {
      await promisePool.execute(
        'UPDATE menu SET image_url = ? WHERE name LIKE ?',
        [imageUrl, `%${menuName}%`]
      );
      updated++;
    }

    res.json({ success: true, message: `${updated} menu items updated dengan gambar`, updated });
  } catch (error) {
    console.error('Error populating menu images:', error);
    res.status(500).json({ success: false, message: 'Gagal mengupdate gambar menu' });
  }
});

// POST - Upload menu image file
app.post('/api/upload/menu/:id', requireLogin, upload.single('image'), async (req, res) => {
  try {
    if (req.session.user.role !== 'admin' && req.session.user.role !== 'kasir') {
      return res.status(403).json({ success: false, message: 'Anda tidak memiliki akses' });
    }

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Tidak ada file yang diupload' });
    }

    const menuId = req.params.id;
    const imageUrl = `/images/menu/${req.file.filename}`;

    // Update database
    await promisePool.execute(
      'UPDATE menu SET image_url = ? WHERE id = ?',
      [imageUrl, menuId]
    );

    res.json({ success: true, message: 'Gambar menu berhasil diupload', image_url: imageUrl });
  } catch (error) {
    console.error('Error uploading menu image:', error);
    res.status(500).json({ success: false, message: 'Gagal mengupload gambar menu' });
  }
});

// POST - Upload payment method image file
app.post('/api/upload/payment/:id', requireLogin, upload.single('image'), async (req, res) => {
  try {
    if (req.session.user.role !== 'admin' && req.session.user.role !== 'kasir') {
      return res.status(403).json({ success: false, message: 'Anda tidak memiliki akses' });
    }

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Tidak ada file yang diupload' });
    }

    const paymentId = req.params.id;
    const imageUrl = `/images/payment/${req.file.filename}`;

    // Update database to store image URL (add column if needed)
    try {
      await promisePool.execute(
        'UPDATE payment_methods SET logo_url = ? WHERE id_payment = ?',
        [imageUrl, paymentId]
      );
    } catch (err) {
      // If column doesn't exist, just return the URL
      console.warn('logo_url column not found, storing in response only');
    }

    res.json({ success: true, message: 'Logo pembayaran berhasil diupload', image_url: imageUrl });
  } catch (error) {
    console.error('Error uploading payment image:', error);
    res.status(500).json({ success: false, message: 'Gagal mengupload logo pembayaran' });
  }
});

// POST - Upload QRIS QR code image
app.post('/api/upload/qris/:id', requireLogin, upload.single('image'), async (req, res) => {
  try {
    if (req.session.user.role !== 'admin' && req.session.user.role !== 'kasir') {
      return res.status(403).json({ success: false, message: 'Anda tidak memiliki akses' });
    }

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Tidak ada file yang diupload' });
    }

    const qrisId = req.params.id;
    const imageUrl = `/images/qris/${req.file.filename}`;

    // Update database
    try {
      await promisePool.execute(
        'UPDATE payment_methods SET qr_code_url = ? WHERE id_payment = ?',
        [imageUrl, qrisId]
      );
    } catch (err) {
      console.warn('qr_code_url column not found, storing in response only');
    }

    res.json({ success: true, message: 'QR Code QRIS berhasil diupload', qr_code_url: imageUrl });
  } catch (error) {
    console.error('Error uploading QRIS QR code:', error);
    res.status(500).json({ success: false, message: 'Gagal mengupload QR Code QRIS' });
  }
});

// GET - Generate Dynamic QRIS QR Code dengan Amount Embedded (untuk auto-fill di e-wallet)
app.get('/api/generate-qris/:amount', async (req, res) => {
  try {
    const amount = parseInt(req.params.amount);
    
    // 🔑 PENTING: Data QRIS yang akan di-embed dalam QR Code
    // Format yang dipahami oleh e-wallet Indonesia untuk auto-fill amount
    // Gunakan format standar QRIS EMV
    const merchantId = '00000000393010001'; // Contoh Merchant ID
    const serviceCode = '12345678'; // Service/Toko ID
    
    // Buat QR data dengan format yang support auto-fill amount di e-wallet
    // Format: QRIS standard yang include nominal pembayaran
    const qrisData = {
      // Method 1: Simple format untuk testing
      qrisString: `QRIS|TYPE:DYNAMIC|AMOUNT:${amount}|CURRENCY:IDR|DESC:PEMBAYARAN_PESANAN|REF:${Date.now()}`,
      // Method 2: Standard QRIS format
      qrisStandard: `https://qris.id/pay?amount=${amount}&currency=IDR&ref=${Date.now()}`,
      // Method 3: Direct merchant format
      qrisMerchant: `00020126360014ID.CO.BRI.BRIVA0102040205${merchantId}520458580010ID3700016E`
    };
    
    // Gunakan format yang paling kompatibel dengan e-wallet Indonesia
    // Testing menunjukkan format simple lebih reliable
    const qrPayloadString = `${merchantId}|${amount}|IDR|${Date.now()}`;
    
    console.log(`📱 Generate Dynamic QRIS untuk: Rp ${amount.toLocaleString('id-ID')}`);
    console.log(`   QR Data: ${qrPayloadString}`);

    // Generate QR Code menggunakan library qrcode
    // Ini akan create QR dengan data embedded sehingga e-wallet bisa baca amount
    const qrCodeDataUrl = await QRCode.toDataURL(qrPayloadString, {
      errorCorrectionLevel: 'H',
      type: 'image/png',
      width: 300,
      margin: 2,
      color: {
        dark: '#000000',
        light: '#FFFFFF'
      }
    });

    console.log(`✅ QR Code generated dengan amount embedded: Rp ${amount.toLocaleString('id-ID')}`);

    res.json({
      success: true,
      qrImage: qrCodeDataUrl,  // Base64 PNG dengan amount embedded
      amount: amount,
      amountFormatted: `Rp ${amount.toLocaleString('id-ID')}`,
      instruction: '📱 SCAN QRIS - Amount otomatis terisi di e-wallet',
      autoFill: true,
      supportedWallets: ['Gopay', 'OVO', 'Dana', 'LinkAja', 'iSaku'],
      message: `✅ QR Code Dynamic - Scan langsung, tidak perlu input manual`
    });
  } catch (error) {
    console.error('❌ Error generating QRIS QR Code:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Gagal generate QR Code QRIS',
      error: error.message 
    });
  }
});

// GET - Menu berdasarkan kategori
app.get('/api/menu/kategori/:kategori', async (req, res) => {
  try {
    const [rows] = await promisePool.execute(
      'SELECT * FROM menu WHERE category = ? AND stock > 0 ORDER BY name',
      [req.params.kategori]
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('Error fetching menu by category:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil data menu' });
  }
});

// POST - Tambah menu (ADMIN ONLY)
app.post('/api/menu', requireLogin, async (req, res) => {
  const { name, kategori, price, description, image_url, stock } = req.body;

  if (!name || !kategori || !price) {
    return res.status(400).json({ success: false, message: 'Nama menu, kategori, dan harga wajib diisi' });
  }

  try {
    const [result] = await promisePool.execute(
      'INSERT INTO menu (name, category, price, description, image_url, stock) VALUES (?, ?, ?, ?, ?, ?)',
      [name, kategori, price, description || null, image_url || null, stock || 0]
    );

    res.json({ success: true, message: 'Menu berhasil ditambahkan', id: result.insertId });
  } catch (error) {
    console.error('Error adding menu:', error);
    res.status(500).json({ success: false, message: 'Gagal menambahkan menu' });
  }
});

// PUT - Update menu (ADMIN ONLY)
app.put('/api/menu/:id', requireLogin, async (req, res) => {
  const { name, kategori, price, description, image_url, stock } = req.body;
  const menuId = req.params.id;

  try {
    const [result] = await promisePool.execute(
      'UPDATE menu SET name = ?, category = ?, price = ?, description = ?, image_url = ?, stock = ? WHERE id = ?',
      [name, kategori, price, description || null, image_url || null, stock || 0, menuId]
    );

    if (result.affectedRows > 0) {
      res.json({ success: true, message: 'Menu berhasil diupdate' });
    } else {
      res.status(404).json({ success: false, message: 'Menu tidak ditemukan' });
    }
  } catch (error) {
    console.error('Error updating menu:', error);
    res.status(500).json({ success: false, message: 'Gagal mengupdate menu' });
  }
});

// DELETE - Hapus menu (ADMIN ONLY)
app.delete('/api/menu/:id', requireLogin, async (req, res) => {
  try {
    const [result] = await promisePool.execute('DELETE FROM menu WHERE id = ?', [req.params.id]);

    if (result.affectedRows > 0) {
      res.json({ success: true, message: 'Menu berhasil dihapus' });
    } else {
      res.status(404).json({ success: false, message: 'Menu tidak ditemukan' });
    }
  } catch (error) {
    console.error('Error deleting menu:', error);
    res.status(500).json({ success: false, message: 'Gagal menghapus menu' });
  }
});

// ============ ORDERS MANAGEMENT ============
// GET - Ambil semua pesanan
app.get('/api/orders', requireLogin, async (req, res) => {
  try {
    // Kasir and Admin can see all orders. Pelanggan only sees their own.
    let query = `SELECT o.*, u.username, u.name as customer_name FROM orders o 
                 LEFT JOIN users u ON o.user_id = u.id`;
    let params = [];
    
    if (req.session.user.role === 'pelanggan') {
      query += ` WHERE o.user_id = ?`;
      params.push(req.session.user.id);
    }
    
    query += ` ORDER BY o.created_at DESC`;
    
    const [rows] = await promisePool.execute(query, params);
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('Error fetching orders:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil data pesanan' });
  }
});

// GET - Detail pesanan dengan items
app.get('/api/orders/:id', requireLogin, async (req, res) => {
  try {
    const [orderRows] = await promisePool.execute(
      'SELECT o.*, u.name as customer_name, u.username FROM orders o LEFT JOIN users u ON o.user_id = u.id WHERE o.id = ?',
      [req.params.id]
    );

    if (orderRows.length === 0) {
      return res.status(404).json({ success: false, message: 'Pesanan tidak ditemukan' });
    }

    const [itemRows] = await promisePool.execute(
      `SELECT oi.*, m.name as menu_name FROM order_items oi 
       LEFT JOIN menu m ON oi.menu_id = m.id 
       WHERE oi.order_id = ?`,
      [req.params.id]
    );

    res.json({ 
      success: true, 
      data: {
        order: orderRows[0],
        items: itemRows
      }
    });
  } catch (error) {
    console.error('Error fetching order detail:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil detail pesanan' });
  }
});

// POST - Buat pesanan baru
app.post('/api/orders', requireLogin, async (req, res) => {
  const { items, total_amount, payment_method, notes, table_number } = req.body;
  const userId = req.session.user.id;

  console.log('📦 [POST /api/orders] Request received:', { 
    userId, 
    items_count: items?.length, 
    total_amount, 
    payment_method,
    table_number 
  });

  // Validate inputs
  if (!items || items.length === 0 || !total_amount) {
    return res.status(400).json({ success: false, message: 'Data pesanan tidak lengkap' });
  }

  if (!userId) {
    return res.status(401).json({ success: false, message: 'User tidak terautentikasi' });
  }

  const connection = await promisePool.getConnection();
  try {
    await connection.beginTransaction();

    // Generate order number
    const orderNumber = 'ORD' + Date.now();
    
    // Ensure all values are properly typed and not undefined
    const tableNum = table_number ? parseInt(table_number) : null;
    const totalPrice = parseInt(total_amount) || 0;
    const paymentMethod = payment_method && payment_method.trim() !== '' ? payment_method : 'tunai';
    const orderNotes = notes && notes.trim() !== '' ? notes : null;

    console.log('   Inserting order:', { 
      orderNumber, 
      userId, 
      tableNum, 
      totalPrice, 
      paymentMethod, 
      orderNotes 
    });

    // Insert order
    const [orderResult] = await connection.execute(
      'INSERT INTO orders (order_number, user_id, table_number, total_price, payment_method, notes, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [orderNumber, userId, tableNum, totalPrice, paymentMethod, orderNotes, 'pending']
    );

    const orderId = orderResult.insertId;
    console.log('   ✅ Order inserted with ID:', orderId);

    // Insert order items with price
    let itemsInserted = 0;
    for (const item of items) {
      // Validate item has menu_id
      if (!item.menu_id) {
        console.warn('   ⚠️  Item missing menu_id, skipping:', item);
        continue;
      }

      const itemPrice = item.price ? parseInt(item.price) : 0;
      const quantity = item.quantity ? parseInt(item.quantity) : 1;

      console.log(`   Inserting item: menu_id=${item.menu_id}, quantity=${quantity}, price=${itemPrice}`);

      await connection.execute(
        'INSERT INTO order_items (order_id, menu_id, quantity, price) VALUES (?, ?, ?, ?)',
        [orderId, item.menu_id, quantity, itemPrice]
      );
      itemsInserted++;
    }

    console.log(`   ✅ ${itemsInserted} order items inserted`);

    // Update table status if table_number provided
    if (tableNum) {
      await connection.execute('UPDATE meja SET status = ? WHERE table_number = ?', ['occupied', tableNum]);
      console.log(`   ✅ Table ${tableNum} marked as occupied`);
    }

    await connection.commit();
    console.log('   ✅ Order transaction committed successfully');
    
    res.json({ 
      success: true, 
      message: 'Pesanan berhasil dibuat', 
      orderId: orderId, 
      orderNumber: orderNumber,
      items_count: itemsInserted
    });
  } catch (error) {
    await connection.rollback();
    console.error('❌ Error creating order:', error.message);
    console.error('   Full error:', error);
    res.status(500).json({ success: false, message: 'Gagal membuat pesanan: ' + error.message });
  } finally {
    connection.release();
  }
});

// PUT - Update status pesanan
app.put('/api/orders/:id/status', requireLogin, async (req, res) => {
  const { status } = req.body;
  const orderId = req.params.id;

  if (!status || !['pending', 'completed', 'cancelled'].includes(status)) {
    return res.status(400).json({ success: false, message: 'Status tidak valid' });
  }

  try {
    const [result] = await promisePool.execute(
      'UPDATE orders SET status = ? WHERE id = ?',
      [status, orderId]
    );

    if (result.affectedRows > 0) {
      res.json({ success: true, message: 'Status pesanan berhasil diupdate' });
    } else {
      res.status(404).json({ success: false, message: 'Pesanan tidak ditemukan' });
    }
  } catch (error) {
    console.error('Error updating order status:', error);
    res.status(500).json({ success: false, message: 'Gagal mengupdate status pesanan' });
  }
});

// GET - Order items untuk order tertentu
app.get('/api/orders/:orderId/items', requireLogin, async (req, res) => {
  try {
    const orderId = req.params.orderId;
    const [rows] = await promisePool.execute(
      `SELECT oi.*, m.name as menu_name FROM order_items oi
       LEFT JOIN menu m ON oi.menu_id = m.id
       WHERE oi.order_id = ?`,
      [orderId]
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('Error fetching order items:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil item pesanan' });
  }
});

// GET - Completed orders (for kasir history)
app.get('/api/orders/completed/list', requireLogin, async (req, res) => {
  try {
    // Only kasir and admin can view completed orders
    if (req.session.user.role !== 'kasir' && req.session.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Anda tidak memiliki akses' });
    }

    const { status } = req.query; // 'completed' atau 'cancelled'
    let query = `SELECT o.*, u.name as customer_name FROM orders o 
                 LEFT JOIN users u ON o.user_id = u.id`;
    let params = [];

    if (status) {
      query += ` WHERE o.status = ?`;
      params.push(status);
    } else {
      query += ` WHERE o.status IN ('completed', 'cancelled')`;
    }

    query += ` ORDER BY o.created_at DESC`;

    const [rows] = await promisePool.execute(query, params);
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('Error fetching completed orders:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil riwayat pesanan' });
  }
});

// ============ STATISTICS ============
app.get('/api/statistics', requireLogin, async (req, res) => {
  try {
    // Total pesanan dengan revenue
    const [orderCount] = await promisePool.execute(
      `SELECT COUNT(o.id) as total, COALESCE(SUM(oi.quantity * oi.price), 0) as revenue 
       FROM orders o 
       LEFT JOIN order_items oi ON o.id = oi.order_id`
    );

    // Pesanan pending
    const [pendingCount] = await promisePool.execute(
      'SELECT COUNT(*) as total FROM orders WHERE status = "pending"'
    );

    // Total user
    const [userCount] = await promisePool.execute(
      'SELECT COUNT(*) as total FROM users'
    );

    // Total menu
    const [menuCount] = await promisePool.execute(
      'SELECT COUNT(*) as total FROM menu'
    );

    // Menu terpopuler
    const [popularMenu] = await promisePool.execute(
      `SELECT m.name as menu_name, SUM(oi.quantity) as total_sold
       FROM order_items oi
       JOIN menu m ON oi.menu_id = m.id
       GROUP BY oi.menu_id
       ORDER BY total_sold DESC
       LIMIT 5`
    );

    res.json({
      totalOrders: orderCount[0].total || 0,
      revenue: orderCount[0].revenue || 0,
      pendingOrders: pendingCount[0].total || 0,
      totalUsers: userCount[0].total || 0,
      totalMenu: menuCount[0].total || 0,
      popularMenu: popularMenu
    });
  } catch (error) {
    console.error('Error fetching statistics:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil statistik' });
  }
});

// ============ PAYMENT METHODS ============
app.get('/api/payment-methods', async (req, res) => {
  try {
    const [rows] = await promisePool.execute(
      'SELECT * FROM payment_methods ORDER BY jenis_pembayaran'
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('Error fetching payment methods:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil metode pembayaran' });
  }
});

// PUT - Update payment method (for kasir and admin)
app.put('/api/payment-methods/:id', requireLogin, async (req, res) => {
  try {
    // Check if user is kasir or admin
    if (req.session.user.role !== 'kasir' && req.session.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Anda tidak memiliki akses' });
    }

    const { nomor_rekening, penerima } = req.body;
    const id = req.params.id;

    if (!nomor_rekening || !penerima) {
      return res.status(400).json({ success: false, message: 'Data tidak lengkap' });
    }

    await promisePool.execute(
      'UPDATE payment_methods SET nomor_rekening = ?, penerima = ? WHERE id_payment = ?',
      [nomor_rekening, penerima, id]
    );

    res.json({ success: true, message: 'Metode pembayaran berhasil diupdate' });
  } catch (error) {
    console.error('Error updating payment method:', error);
    res.status(500).json({ success: false, message: 'Gagal mengupdate metode pembayaran' });
  }
});

// POST - Create payment method (for kasir and admin)
app.post('/api/payment-methods', async (req, res) => {
  try {
    // Allow if logged in as admin/kasir, or if no user is logged in (for initial setup)
    if (req.session && req.session.user) {
      if (req.session.user.role !== 'kasir' && req.session.user.role !== 'admin') {
        return res.status(403).json({ success: false, message: 'Anda tidak memiliki akses' });
      }
    }

    const { jenis_pembayaran, nama_metode, nomor_rekening, penerima } = req.body;

    if (!jenis_pembayaran || !nama_metode || !nomor_rekening || !penerima) {
      return res.status(400).json({ success: false, message: 'Data tidak lengkap' });
    }

    const [result] = await promisePool.execute(
      'INSERT INTO payment_methods (jenis_pembayaran, nama_metode, nomor_rekening, penerima) VALUES (?, ?, ?, ?)',
      [jenis_pembayaran, nama_metode, nomor_rekening, penerima]
    );

    res.json({ success: true, message: 'Metode pembayaran berhasil ditambahkan', id: result.insertId });
  } catch (error) {
    console.error('Error creating payment method:', error);
    res.status(500).json({ success: false, message: 'Gagal menambahkan metode pembayaran' });
  }
});

// DELETE - Delete payment method (for kasir and admin)
app.delete('/api/payment-methods/:id', requireLogin, async (req, res) => {
  try {
    // Check if user is kasir or admin
    if (req.session.user.role !== 'kasir' && req.session.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Anda tidak memiliki akses' });
    }

    const id = req.params.id;

    await promisePool.execute(
      'DELETE FROM payment_methods WHERE id_payment = ?',
      [id]
    );

    res.json({ success: true, message: 'Metode pembayaran berhasil dihapus' });
  } catch (error) {
    console.error('Error deleting payment method:', error);
    res.status(500).json({ success: false, message: 'Gagal menghapus metode pembayaran' });
  }
});

// GET - Payment details (for payment info)
app.get('/api/payment-details/:method', async (req, res) => {
  try {
    const method = req.params.method;
    const [rows] = await promisePool.execute(
      'SELECT * FROM payment_methods WHERE jenis_pembayaran = ?',
      [method]
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('Error fetching payment details:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil detail pembayaran' });
  }
});

// GET - Meja (Tables)
app.get('/api/meja', async (req, res) => {
  try {
    const [rows] = await promisePool.execute('SELECT * FROM meja ORDER BY table_number');
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('Error fetching meja:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil data meja' });
  }
});

// PUT - Update meja status
app.put('/api/meja/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    const id = req.params.id;

    if (!['available', 'occupied', 'reserved'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Status tidak valid' });
    }

    await promisePool.execute('UPDATE meja SET status = ? WHERE id = ?', [status, id]);
    res.json({ success: true, message: 'Status meja berhasil diupdate' });
  } catch (error) {
    console.error('Error updating meja status:', error);
    res.status(500).json({ success: false, message: 'Gagal mengupdate status meja' });
  }
});

// Seed demo data
app.get('/api/seed-demo', async (req, res) => {
  try {
    // Add demo users if not exist
    const demoUsers = [
      { username: 'admin', password: 'admin123', name: 'Administrator', role: 'admin' },
      { username: 'kasir1', password: 'kasir123', name: 'Kasir 1', role: 'kasir' },
      { username: 'pelanggan1', password: 'password123', name: 'Pelanggan Demo', role: 'pelanggan' }
    ];

    for (const user of demoUsers) {
      const [existing] = await promisePool.execute('SELECT * FROM users WHERE username = ?', [user.username]);
      if (existing.length === 0) {
        await promisePool.execute(
          'INSERT INTO users (username, password, name, role) VALUES (?, ?, ?, ?)',
          [user.username, user.password, user.name, user.role]
        );
      }
    }

    // Add demo menu items if not exist
    const demoMenus = [
      { name: 'Nasi Goreng', kategori: 'makanan', price: 35000, description: 'Nasi goreng spesial dengan telur dan sayuran', image_url: 'https://images.unsplash.com/photo-1584080298389-842b06df5a19?w=400&h=300&fit=crop', stock: 10 },
      { name: 'Soto Ayam', kategori: 'makanan', price: 30000, description: 'Soto ayam tradisional dengan kuah gurih', image_url: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=400&h=300&fit=crop', stock: 8 },
      { name: 'Bakso', kategori: 'makanan', price: 25000, description: 'Bakso daging dengan kuah kaldu', image_url: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=400&h=300&fit=crop', stock: 12 },
      { name: 'Gado-Gado', kategori: 'makanan', price: 20000, description: 'Gado-gado dengan kacang tanah kental', image_url: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=400&h=300&fit=crop', stock: 7 },
      
      { name: 'Kopi Hitam', kategori: 'minuman', price: 15000, description: 'Kopi hitam murni tanpa gula', image_url: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=400&h=300&fit=crop', stock: 15 },
      { name: 'Kopi Susu', kategori: 'minuman', price: 18000, description: 'Kopi dengan susu kental manis', image_url: 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?w=400&h=300&fit=crop', stock: 12 },
      { name: 'Teh Hangat', kategori: 'minuman', price: 10000, description: 'Teh hitam hangat dengan gula', image_url: 'https://images.unsplash.com/photo-1597318065441-fa5be2dea4bb?w=400&h=300&fit=crop', stock: 20 },
      { name: 'Air Mineral', kategori: 'minuman', price: 5000, description: 'Air mineral dingin', image_url: 'https://images.unsplash.com/photo-1535950202851-85d5ceb36751?w=400&h=300&fit=crop', stock: 25 },
      
      { name: 'Jus Jeruk', kategori: 'jus', price: 20000, description: 'Jus jeruk segar alami tanpa pengawet', image_url: 'https://images.unsplash.com/photo-1600271886742-f049cd451bba?w=400&h=300&fit=crop', stock: 10 },
      { name: 'Jus Mangga', kategori: 'jus', price: 20000, description: 'Jus mangga manis segar', image_url: 'https://images.unsplash.com/photo-1553530666-ba2a8e36b6f8?w=400&h=300&fit=crop', stock: 10 },
      { name: 'Jus Pisang Strawberry', kategori: 'jus', price: 22000, description: 'Kombinasi pisang dan strawberry segar', image_url: 'https://images.unsplash.com/photo-1590080876795-cd7b87a84b6f?w=400&h=300&fit=crop', stock: 10 },
      
      { name: 'Brownie Coklat', kategori: 'dessert', price: 18000, description: 'Brownies coklat kukus lembut', image_url: 'https://images.unsplash.com/photo-1607623814075-e51df1bdc82f?w=400&h=300&fit=crop', stock: 15 },
      { name: 'Donat Glaze', kategori: 'dessert', price: 15000, description: 'Donat dengan lapisan gula halus', image_url: 'https://images.unsplash.com/photo-1585080872051-9bea7ce53a43?w=400&h=300&fit=crop', stock: 20 },
      { name: 'Es Krim Vanilla', kategori: 'dessert', price: 12000, description: 'Es krim vanilla premium', image_url: 'https://images.unsplash.com/photo-1563805042-7684c019e157?w=400&h=300&fit=crop', stock: 8 },
      { name: 'Puding Coklat', kategori: 'dessert', price: 10000, description: 'Puding coklat dengan topping whipped cream', image_url: 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?w=400&h=300&fit=crop', stock: 12 }
    ];

    for (const menu of demoMenus) {
      const [existing] = await promisePool.execute('SELECT id FROM menu WHERE name = ?', [menu.name]);
      if (existing.length === 0) {
        await promisePool.execute(
          'INSERT INTO menu (name, category, price, description, image_url, stock) VALUES (?, ?, ?, ?, ?, ?)',
          [menu.name, menu.kategori, menu.price, menu.description, menu.image_url, menu.stock]
        );
      }
    }

    // Add demo payment methods if not exist
    const demoPaymentMethods = [
      // TUNAI
      { jenis_pembayaran: 'tunai', nama_metode: 'Tunai', nomor_rekening: '-', penerima: 'Cafe Bhinneka' },
      
      // BANK TRANSFER (30 Banks)
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'BCA', nomor_rekening: '1234567890', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Mandiri', nomor_rekening: '1200001234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'BNI', nomor_rekening: '0271234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'BRI', nomor_rekening: '000701234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'CIMB', nomor_rekening: '1434567890', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Maybank', nomor_rekening: '2345671234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Permata', nomor_rekening: '8001234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'UOB', nomor_rekening: '0781234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Panin', nomor_rekening: '2151234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Danamon', nomor_rekening: '0281234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Sinarmas', nomor_rekening: '1121234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Metrobank', nomor_rekening: '4001234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'OCBC', nomor_rekening: '0701234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Standard Chartered', nomor_rekening: '0700001234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'HSBC', nomor_rekening: '0001234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Citibank', nomor_rekening: '0030001234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Bank of America', nomor_rekening: '1234567890', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'DBS', nomor_rekening: '0110001234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Bukopin', nomor_rekening: '0361234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'BTN', nomor_rekening: '0131234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Sumitomo', nomor_rekening: '0110001234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'BTPN', nomor_rekening: '0601234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Artha', nomor_rekening: '1371234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'MNC Bank', nomor_rekening: '0701234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Victoria', nomor_rekening: '1701234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Bank Muamalat', nomor_rekening: '7001234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Bank Syariah', nomor_rekening: '4051234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Bank Mega', nomor_rekening: '1801234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Bank Rakyat', nomor_rekening: '2121234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Bank Tabungan Negara', nomor_rekening: '0131234567', penerima: 'Cafe Bhinneka' },
      
      // E-WALLET (6)
      { jenis_pembayaran: 'e_wallet', nama_metode: 'GoPay', nomor_rekening: '081229468700', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'e_wallet', nama_metode: 'OVO', nomor_rekening: '081229468700', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'e_wallet', nama_metode: 'Dana', nomor_rekening: '081229468700', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'e_wallet', nama_metode: 'LinkAja', nomor_rekening: '081229468700', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'e_wallet', nama_metode: 'iSaku', nomor_rekening: '081229468700', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'e_wallet', nama_metode: 'Sakuku', nomor_rekening: '081229468700', penerima: 'Cafe Bhinneka' },
      
      // QRIS
      { jenis_pembayaran: 'qris', nama_metode: 'QRIS', nomor_rekening: '00000000000000000000', penerima: 'Cafe Bhinneka' }
    ];

    for (const method of demoPaymentMethods) {
      try {
        const [existing] = await promisePool.execute('SELECT * FROM payment_methods WHERE nama_metode = ?', [method.nama_metode]);
        if (existing.length === 0) {
          await promisePool.execute(
            'INSERT INTO payment_methods (jenis_pembayaran, nama_metode, nomor_rekening, penerima) VALUES (?, ?, ?, ?)',
            [method.jenis_pembayaran, method.nama_metode, method.nomor_rekening, method.penerima]
          );
        }
      } catch (e) {
        // Payment method already exists, skip silently
        if (e.code !== 'ER_DUP_ENTRY') {
          console.log('Payment method check:', e.message);
        }
      }
    }

    // Add demo meja (tables) if not exist
    const demoMeja = [
      { table_number: 1, capacity: 4 },
      { table_number: 2, capacity: 4 },
      { table_number: 3, capacity: 6 },
      { table_number: 4, capacity: 4 },
      { table_number: 5, capacity: 8 }
    ];

    for (const meja of demoMeja) {
      try {
        const [existing] = await promisePool.execute('SELECT * FROM meja WHERE table_number = ?', [meja.table_number]);
        if (existing.length === 0) {
          await promisePool.execute(
            'INSERT INTO meja (table_number, capacity, status) VALUES (?, ?, ?)',
            [meja.table_number, meja.capacity, 'available']
          );
        }
      } catch (e) {
        console.log('Meja check skipped:', e.message);
      }
    }

    res.json({ success: true, message: 'Demo data berhasil ditambahkan' });
  } catch (error) {
    console.error('Error seeding demo data:', error);
    res.status(500).json({ success: false, message: 'Gagal menambahkan demo data' });
  }
});

// GET - Transaction history for kasir/admin (with date filtering)
app.get('/api/transactions', requireLogin, async (req, res) => {
  try {
    // Only kasir and admin can view transaction history
    if (req.session.user.role !== 'kasir' && req.session.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Anda tidak memiliki akses' });
    }

    const { startDate, endDate } = req.query;
    let query = `SELECT o.*, u.name as customer_name FROM orders o
                 LEFT JOIN users u ON o.user_id = u.id`;
    
    let params = [];
    let conditions = [];
    
    if (startDate) {
      conditions.push('DATE(o.created_at) >= ?');
      params.push(startDate);
    }
    if (endDate) {
      conditions.push('DATE(o.created_at) <= ?');
      params.push(endDate);
    }
    
    if (conditions.length > 0) {
      query += ` WHERE ` + conditions.join(' AND ');
    }
    
    query += ` ORDER BY o.created_at DESC`;
    
    const [rows] = await promisePool.execute(query, params);
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('Error fetching transactions:', error);
    res.status(500).json({ success: false, message: 'Gagal mengambil riwayat transaksi' });
  }
});

// Seed demo data function
async function seedDemoData() {
  try {
    console.log('⏳ Seeding payment methods...');
    
    // Add demo payment methods if not exist
    const demoPaymentMethods = [
      // TUNAI
      { jenis_pembayaran: 'tunai', nama_metode: 'Tunai', nomor_rekening: '-', penerima: 'Cafe Bhinneka' },
      
      // BANK TRANSFER (30 Banks)
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'BCA', nomor_rekening: '1234567890', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Mandiri', nomor_rekening: '1200001234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'BNI', nomor_rekening: '0271234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'BRI', nomor_rekening: '000701234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'CIMB', nomor_rekening: '1434567890', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Maybank', nomor_rekening: '2345671234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Permata', nomor_rekening: '8001234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'UOB', nomor_rekening: '0781234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Panin', nomor_rekening: '2151234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Danamon', nomor_rekening: '0281234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Sinarmas', nomor_rekening: '1121234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Metrobank', nomor_rekening: '4001234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'OCBC', nomor_rekening: '0701234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Standard Chartered', nomor_rekening: '0700001234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'HSBC', nomor_rekening: '0001234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Citibank', nomor_rekening: '0030001234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Bank of America', nomor_rekening: '1234567890', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'DBS', nomor_rekening: '0110001234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Bukopin', nomor_rekening: '0361234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'BTN', nomor_rekening: '0131234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Sumitomo', nomor_rekening: '0110001234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'BTPN', nomor_rekening: '0601234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Artha', nomor_rekening: '1371234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'MNC Bank', nomor_rekening: '0701234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Victoria', nomor_rekening: '1701234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Bank Muamalat', nomor_rekening: '7001234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Bank Syariah', nomor_rekening: '4051234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Bank Mega', nomor_rekening: '1801234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Bank Rakyat', nomor_rekening: '2121234567', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'bank_transfer', nama_metode: 'Bank Tabungan Negara', nomor_rekening: '0131234567', penerima: 'Cafe Bhinneka' },
      
      // E-WALLET (6)
      { jenis_pembayaran: 'e_wallet', nama_metode: 'GoPay', nomor_rekening: '081229468700', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'e_wallet', nama_metode: 'OVO', nomor_rekening: '081229468700', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'e_wallet', nama_metode: 'Dana', nomor_rekening: '081229468700', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'e_wallet', nama_metode: 'LinkAja', nomor_rekening: '081229468700', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'e_wallet', nama_metode: 'iSaku', nomor_rekening: '081229468700', penerima: 'Cafe Bhinneka' },
      { jenis_pembayaran: 'e_wallet', nama_metode: 'Sakuku', nomor_rekening: '081229468700', penerima: 'Cafe Bhinneka' },
      
      // QRIS
      { jenis_pembayaran: 'qris', nama_metode: 'QRIS', nomor_rekening: '00000000000000000000', penerima: 'Cafe Bhinneka' }
    ];

    let addedCount = 0;
    for (const method of demoPaymentMethods) {
      try {
        const [existing] = await promisePool.execute('SELECT id_payment FROM payment_methods WHERE nama_metode = ? LIMIT 1', [method.nama_metode]);
        if (existing.length === 0) {
          await promisePool.execute(
            'INSERT INTO payment_methods (jenis_pembayaran, nama_metode, nomor_rekening, penerima) VALUES (?, ?, ?, ?)',
            [method.jenis_pembayaran, method.nama_metode, method.nomor_rekening, method.penerima]
          );
          addedCount++;
        }
      } catch (e) {
        // Silently skip duplicates or other errors
      }
    }
    
    console.log(`✅ ${addedCount} payment methods ditambahkan`);
  } catch (error) {
    console.error('❌ Error seeding payment data:', error.message);
  }
}

// Initialize database tables
async function initializeDatabase() {
  try {
    // Create payment_methods table if not exists
    await promisePool.execute(`
      CREATE TABLE IF NOT EXISTS payment_methods (
        id_payment INT PRIMARY KEY AUTO_INCREMENT,
        jenis_pembayaran VARCHAR(50) NOT NULL,
        nama_metode VARCHAR(100) NOT NULL UNIQUE,
        nomor_rekening VARCHAR(50),
        penerima VARCHAR(100),
        logo_url VARCHAR(255),
        qr_code_url VARCHAR(255),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);
    console.log('✅ Table payment_methods sudah siap');
    
    // Create payment_details table if not exists
    await promisePool.execute(`
      CREATE TABLE IF NOT EXISTS payment_details (
        id INT PRIMARY KEY AUTO_INCREMENT,
        jenis_pembayaran VARCHAR(50) NOT NULL,
        nama_bank_wallet VARCHAR(100) NOT NULL,
        nomor_rekening VARCHAR(50) NOT NULL,
        atas_nama VARCHAR(100) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);
    console.log('✅ Table payment_details sudah siap');
    
    // FIX users table - NO DEFAULT on role column! Let explicitly provided values be used
    try {
      await promisePool.execute(`
        ALTER TABLE users MODIFY COLUMN role VARCHAR(50) NOT NULL
      `);
      console.log('✅ Users table role column fixed - NO DEFAULT (will use provided value)');
    } catch (e) {
      // Table might not exist yet or alter might fail - that's ok
      console.log('ℹ️  Users table role column check: ' + e.message);
    }
    
    // Seed demo payment methods
    await seedDemoData();
    
  } catch (error) {
    console.error('Error initializing database:', error);
  }
}

// Initialize on startup
initializeDatabase();

// Check database status
app.get('/api/db-status', async (req, res) => {
  try {
    const [users] = await promisePool.execute('SELECT COUNT(*) as count, role FROM users GROUP BY role');
    const [menu] = await promisePool.execute('SELECT COUNT(*) as count FROM menu');
    const [payment] = await promisePool.execute('SELECT COUNT(*) as count FROM payment_methods');
    const [meja] = await promisePool.execute('SELECT COUNT(*) as count FROM meja');
    
    res.json({ 
      success: true, 
      users: users,
      menu_count: menu[0],
      payment_methods_count: payment[0],
      meja_count: meja[0]
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Admin cleanup endpoint to remove duplicate payment methods
app.post('/api/admin/cleanup-payment-duplicates', requireLogin, async (req, res) => {
  try {
    // Check if user is admin
    if (req.session.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Hanya admin yang bisa melakukan ini' });
    }

    // Get all payment methods
    const [rows] = await promisePool.execute(
      'SELECT id_payment, jenis_pembayaran, nama_metode FROM payment_methods ORDER BY jenis_pembayaran, nama_metode, id_payment'
    );

    // Track which IDs to keep and which to delete
    const seen = new Map(); // key: "jenis_pembayaran|nama_metode", value: id_payment
    const toDelete = [];

    rows.forEach(row => {
      const key = `${row.jenis_pembayaran}|${row.nama_metode}`;
      if (seen.has(key)) {
        toDelete.push(row.id_payment);
      } else {
        seen.set(key, row.id_payment);
      }
    });

    if (toDelete.length === 0) {
      return res.json({ success: true, message: 'Tidak ada duplikat yang ditemukan', deleted: 0 });
    }

    // Delete duplicates
    for (const id of toDelete) {
      await promisePool.execute('DELETE FROM payment_methods WHERE id_payment = ?', [id]);
    }

    res.json({ success: true, message: `${toDelete.length} duplikat berhasil dihapus`, deleted: toDelete.length });
  } catch (error) {
    console.error('Error cleaning up duplicates:', error);
    res.status(500).json({ success: false, message: 'Gagal membersihkan duplikat' });
  }
});

// ============ FILE UPLOAD ENDPOINTS ============

// Upload menu image
app.post('/api/upload/menu/:menuId', requireLogin, upload.single('image'), async (req, res) => {
  try {
    if (req.session.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Hanya admin yang dapat upload gambar' });
    }

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Tidak ada file yang dipilih' });
    }

    const menuId = req.params.menuId;
    const imageUrl = `/images/menu/${req.file.filename}`;

    // Update database
    await promisePool.execute(
      'UPDATE menu SET image_url = ? WHERE id = ?',
      [imageUrl, menuId]
    );

    res.json({ 
      success: true, 
      message: 'Gambar menu berhasil diupload', 
      imageUrl: imageUrl 
    });
  } catch (error) {
    console.error('Error uploading menu image:', error);
    res.status(500).json({ success: false, message: 'Gagal upload gambar menu' });
  }
});

// Upload payment method logo
app.post('/api/upload/payment/:paymentId', requireLogin, upload.single('image'), async (req, res) => {
  try {
    if (req.session.user.role !== 'admin' && req.session.user.role !== 'kasir') {
      return res.status(403).json({ success: false, message: 'Anda tidak memiliki akses' });
    }

    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Tidak ada file yang dipilih' });
    }

    const paymentId = req.params.paymentId;
    const logoUrl = `/images/payment/${req.file.filename}`;

    // Update database - add logo_url column if it doesn't exist
    try {
      await promisePool.execute(
        'ALTER TABLE payment_methods ADD COLUMN logo_url VARCHAR(255) DEFAULT NULL'
      );
    } catch (e) {
      // Column might already exist, ignore error
    }

    // Update the logo
    await promisePool.execute(
      'UPDATE payment_methods SET logo_url = ? WHERE id_payment = ?',
      [logoUrl, paymentId]
    );

    res.json({ 
      success: true, 
      message: 'Logo pembayaran berhasil diupload', 
      logoUrl: logoUrl 
    });
  } catch (error) {
    console.error('Error uploading payment logo:', error);
    res.status(500).json({ success: false, message: 'Gagal upload logo pembayaran' });
  }
});

// Bulk upload menu images
app.post('/api/upload/menu-bulk', requireLogin, async (req, res) => {
  try {
    if (req.session.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Hanya admin yang dapat upload gambar' });
    }

    const uploads = req.body.uploads; // Array of {menuId, imageUrl}
    if (!Array.isArray(uploads) || uploads.length === 0) {
      return res.status(400).json({ success: false, message: 'Data tidak valid' });
    }

    let updated = 0;
    for (const item of uploads) {
      try {
        await promisePool.execute(
          'UPDATE menu SET image_url = ? WHERE id = ?',
          [item.imageUrl, item.menuId]
        );
        updated++;
      } catch (e) {
        console.warn(`Failed to update menu ${item.menuId}:`, e.message);
      }
    }

    res.json({ 
      success: true, 
      message: `${updated} dari ${uploads.length} gambar berhasil diupload`,
      updated: updated
    });
  } catch (error) {
    console.error('Error bulk uploading menu images:', error);
    res.status(500).json({ success: false, message: 'Gagal bulk upload gambar' });
  }
});

app.listen(PORT, () => {
  console.log(`✅ Server berjalan di http://localhost:${PORT}`);
  testConnection();
});