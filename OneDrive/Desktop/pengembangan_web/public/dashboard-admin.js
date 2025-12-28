// Global variables
let currentEditUserId = null;
let currentEditMenuId = null;
let currentEditPaymentId = null;

// ======== UTILITY FUNCTIONS ========
// Format currency with Rupiah (Rp)
function formatCurrency(value) {
    if (typeof value !== 'number' || value < 0) return 'Rp 0';
    return new Intl.NumberFormat('id-ID', {
        style: 'currency',
        currency: 'IDR',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
    }).format(value);
}

// Get readable status text with badge styling
function getStatusText(status) {
    const badges = {
        'pending': '<span class="badge badge-warning">Tertunda</span>',
        'completed': '<span class="badge badge-success">Selesai</span>',
        'failed': '<span class="badge badge-danger">Gagal</span>',
        'cancelled': '<span class="badge badge-danger">Dibatalkan</span>'
    };
    return badges[status] || `<span>${status}</span>`;
}

// Show/hide message notifications
function showMessage(messageDiv, message, type) {
    if (typeof messageDiv === 'string') {
        messageDiv = document.getElementById(messageDiv);
    }
    if (!messageDiv) return;
    
    messageDiv.className = `message ${type}`;
    messageDiv.textContent = message;
    messageDiv.style.display = 'block';
    
    setTimeout(() => {
        messageDiv.style.display = 'none';
    }, 3000);
}

// Logout function
async function logout() {
    try {
        const response = await fetch('/api/logout', { method: 'POST' });
        const data = await response.json();
        
        if (data.success) {
            window.location.href = '/';
        } else {
            alert('Logout gagal');
        }
    } catch (error) {
        console.error('Logout error:', error);
        window.location.href = '/';
    }
}

// Session check function
async function checkSession() {
    try {
        const response = await fetch('/api/check-session');
        const data = await response.json();
        
        if (data.loggedIn) {
            document.getElementById('username').textContent = `Halo, ${data.user.username}`;
            return data.user;
        } else {
            window.location.href = '/';
            return null;
        }
    } catch (error) {
        console.error('Session check error:', error);
        window.location.href = '/';
        return null;
    }
}

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    console.log('🚀 DOMContentLoaded triggered');
    checkSession();
    setupEventListeners();
    loadStatistics();
});

// checkSession() is defined in utils.js - imported globally

function setupEventListeners() {
    try {
        console.log('📌 Setting up event listeners...');
        
        // Sidebar menu click handlers
        const sidebarLinks = document.querySelectorAll('.sidebar a[data-menu]');
        console.log('Found sidebar links:', sidebarLinks.length);
        
        sidebarLinks.forEach(link => {
            link.addEventListener('click', function(e) {
                e.preventDefault();
                const menu = this.getAttribute('data-menu');
                console.log('✅ Sidebar clicked:', menu);
                
                if (menu === 'logout') {
                    logout();
                    return;
                }

                // Update active menu
                document.querySelectorAll('.sidebar a').forEach(a => a.classList.remove('active'));
                this.classList.add('active');

                // Hide all sections
                document.querySelectorAll('[id$="-section"]').forEach(section => {
                    section.classList.add('hidden');
                });

                // Show selected section
                const sectionId = menu + '-section';
                const section = document.getElementById(sectionId);
                if (section) {
                    section.classList.remove('hidden');
                    console.log('✅ Section shown:', sectionId);
                    
                    // Load data
                    if (menu === 'orders') loadOrders();
                    if (menu === 'menu') loadMenu();
                    if (menu === 'users') loadUsers();
                    if (menu === 'payment') loadPaymentMethods();
                    if (menu === 'tables') loadTableStatus();
                } else {
                    console.warn('⚠️ Section not found:', sectionId);
                }
            });
        });

        // Modal button handlers
        const addUserBtn = document.getElementById('addUserBtn');
        if (addUserBtn) addUserBtn.addEventListener('click', openUserModal);
        
        const addMenuBtn = document.getElementById('addMenuBtn');
        if (addMenuBtn) addMenuBtn.addEventListener('click', openMenuModal);
        
        const addPaymentBtn = document.getElementById('addPaymentBtn');
        if (addPaymentBtn) addPaymentBtn.addEventListener('click', openPaymentModal);

        // Close modal buttons
        const closeUserModal_btn = document.getElementById('closeUserModal');
        if (closeUserModal_btn) closeUserModal_btn.addEventListener('click', closeUserModal);
        
        const cancelUserBtn = document.getElementById('cancelUserBtn');
        if (cancelUserBtn) cancelUserBtn.addEventListener('click', closeUserModal);
        
        const closeMenuModal_btn = document.getElementById('closeMenuModal');
        if (closeMenuModal_btn) closeMenuModal_btn.addEventListener('click', closeMenuModal);
        
        const cancelMenuBtn = document.getElementById('cancelMenuBtn');
        if (cancelMenuBtn) cancelMenuBtn.addEventListener('click', closeMenuModal);
        
        const closePaymentModal_btn = document.getElementById('closePaymentModal');
        if (closePaymentModal_btn) closePaymentModal_btn.addEventListener('click', closePaymentModal);
        
        const cancelPaymentBtn = document.getElementById('cancelPaymentBtn');
        if (cancelPaymentBtn) cancelPaymentBtn.addEventListener('click', closePaymentModal);

        // Form submissions
        const userForm = document.getElementById('userForm');
        if (userForm) userForm.addEventListener('submit', submitUserForm);

        const menuForm = document.getElementById('menuForm');
        if (menuForm) menuForm.addEventListener('submit', submitMenuForm);
        
        const paymentForm = document.getElementById('paymentForm');
        if (paymentForm) paymentForm.addEventListener('submit', submitPaymentForm);

        // Logout button
        const logoutBtn = document.getElementById('logoutBtn');
        if (logoutBtn) logoutBtn.addEventListener('click', logout);

        // Close modal on outside click
        const userModal = document.getElementById('userModal');
        if (userModal) {
            userModal.addEventListener('click', function(e) {
                if (e.target === this) closeUserModal();
            });
        }
        
        const menuModal = document.getElementById('menuModal');
        if (menuModal) {
            menuModal.addEventListener('click', function(e) {
                if (e.target === this) closeMenuModal();
            });
        }
        
        const paymentModal = document.getElementById('paymentModal');
        if (paymentModal) {
            paymentModal.addEventListener('click', function(e) {
                if (e.target === this) closePaymentModal();
            });
        }
        
        console.log('✅ Event listeners setup completed');
    } catch (error) {
        console.error('❌ Error in setupEventListeners:', error);
    }
}

// ======== STATISTICS & DATA LOADING ========
async function loadStatistics() {
    try {
        const response = await fetch('/api/statistics');
        const data = await response.json();

        const totalOrders = document.getElementById('totalOrders');
        if (totalOrders) totalOrders.textContent = data.totalOrders || 0;
        
        const pendingOrders = document.getElementById('pendingOrders');
        if (pendingOrders) pendingOrders.textContent = data.pendingOrders || 0;
        
        const totalUsers = document.getElementById('totalUsers');
        if (totalUsers) totalUsers.textContent = data.totalUsers || 0;
        
        const totalMenu = document.getElementById('totalMenu');
        if (totalMenu) totalMenu.textContent = data.totalMenu || 0;
        
        const revenue = document.getElementById('revenue');
        if (revenue) revenue.textContent = formatCurrency(data.revenue || 0);
    } catch (error) {
        console.error('Error loading statistics:', error);
    }
}

async function loadOrders() {
    try {
        const response = await fetch('/api/orders');
        const data = await response.json();
        
        const ordersList = document.getElementById('ordersList');
        if (!ordersList) return;
        
        ordersList.innerHTML = '';
        const orders = data.data || data || [];
        
        if (Array.isArray(orders) && orders.length > 0) {
            orders.forEach(order => {
                const row = document.createElement('tr');
                row.innerHTML = '<td>' + (order.id || '-') + '</td>' +
                    '<td>' + (order.user_id || '-') + '</td>' +
                    '<td>' + formatCurrency(order.total_price || 0) + '</td>' +
                    '<td><span class="badge badge-warning">' + (order.status || 'pending') + '</span></td>' +
                    '<td>' + (new Date(order.created_at).toLocaleDateString('id-ID')) + '</td>';
                ordersList.appendChild(row);
            });
        } else {
            ordersList.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 20px;">Tidak ada pesanan</td></tr>';
        }
    } catch (error) {
        console.error('Error loading orders:', error);
    }
}

async function loadMenu() {
    try {
        const response = await fetch('/api/menu');
        const data = await response.json();
        
        const menuList = document.getElementById('menuList');
        if (!menuList) return;
        
        menuList.innerHTML = '';
        const menus = data.data || data || [];
        
        if (Array.isArray(menus) && menus.length > 0) {
            menus.forEach(menu => {
                const row = document.createElement('tr');
                const status = menu.is_available ? '<span class="badge badge-success">Tersedia</span>' : '<span class="badge badge-danger">Tidak Tersedia</span>';
                row.innerHTML = '<td>' + (menu.name || '-') + '</td>' +
                    '<td>' + (menu.kategori || '-') + '</td>' +
                    '<td>' + formatCurrency(menu.price || 0) + '</td>' +
                    '<td>' + status + '</td>' +
                    '<td><button class="btn btn-sm btn-primary" onclick="editMenu(' + menu.id + ')">Edit</button> ' +
                    '<button class="btn btn-sm btn-danger" onclick="deleteMenu(' + menu.id + ')">Hapus</button></td>';
                menuList.appendChild(row);
            });
        } else {
            menuList.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 20px;">Tidak ada menu</td></tr>';
        }
    } catch (error) {
        console.error('Error loading menu:', error);
    }
}

async function loadUsers() {
    try {
        const response = await fetch('/api/users');
        const data = await response.json();

        const usersList = document.getElementById('usersList');
        if (!usersList) return;
        
        usersList.innerHTML = '';
        const users = data.data || data || [];
        
        if (Array.isArray(users) && users.length > 0) {
            users.forEach(user => {
                const row = document.createElement('tr');
                const roleColor = user.role === 'admin' ? '#e74c3c' : user.role === 'kasir' ? '#3498db' : '#27ae60';
                row.innerHTML = '<td>' + (user.username || '-') + '</td>' +
                    '<td>' + (user.name || '-') + '</td>' +
                    '<td><span style="background: ' + roleColor + '; color: white; padding: 4px 8px; border-radius: 4px; font-size: 12px;">' + (user.role || 'pelanggan') + '</span></td>' +
                    '<td>' + (new Date(user.created_at).toLocaleDateString('id-ID')) + '</td>' +
                    '<td><button class="btn btn-sm btn-primary" onclick="editUser(' + user.id + ')">Edit</button> ' +
                    '<button class="btn btn-sm btn-danger" onclick="deleteUser(' + user.id + ')">Hapus</button></td>';
                usersList.appendChild(row);
            });
        } else {
            usersList.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 20px;">Tidak ada user</td></tr>';
        }
    } catch (error) {
        console.error('Error loading users:', error);
    }
}

async function loadPaymentMethods() {
    try {
        const response = await fetch('/api/payment-methods');
        const data = await response.json();
        
        const container = document.getElementById('paymentMethodsList');
        if (!container) return;
        
        container.innerHTML = '';
        const methods = data.data || data;
        
        if (methods && Array.isArray(methods) && methods.length > 0) {
            methods.forEach(method => {
                const card = document.createElement('div');
                card.style.cssText = 'border: 1px solid #ddd; padding: 15px; border-radius: 8px; background: #f9f9f9; margin-bottom: 10px;';
                card.innerHTML = '<div style="font-weight: bold; margin-bottom: 10px;">' + (method.nama_metode || 'Unknown') + '</div>' +
                    '<div style="font-size: 12px; color: #666; margin-bottom: 5px;">Jenis: ' + (method.jenis_pembayaran || '-') + '</div>' +
                    '<div style="font-size: 12px; color: #666; margin-bottom: 5px;">Nomor: ' + (method.nomor_rekening || '-') + '</div>' +
                    '<div style="font-size: 12px; color: #666; margin-bottom: 10px;">Penerima: ' + (method.penerima || '-') + '</div>' +
                    '<div style="display: flex; gap: 5px;"><button class="btn btn-sm btn-primary" onclick="editPaymentMethod(' + (method.id_payment || 0) + ')">Edit</button> ' +
                    '<button class="btn btn-sm btn-danger" onclick="deleteAdminPaymentMethod(' + (method.id_payment || 0) + ')">Hapus</button></div>';
                container.appendChild(card);
            });
        } else {
            container.innerHTML = '<div style="text-align: center; padding: 20px; color: #999;">Tidak ada metode pembayaran</div>';
        }
    } catch (error) {
        console.error('Error loading payment methods:', error);
        const container = document.getElementById('paymentMethodsList');
        if (container) {
            container.innerHTML = '<div style="color: red; padding: 20px; text-align: center;">Error loading payment methods</div>';
        }
    }
}

async function loadTableStatus() {
    try {
        const response = await fetch('/api/meja');
        const data = await response.json();
        
        const tablesGrid = document.getElementById('tablesGrid');
        if (!tablesGrid) return;
        
        tablesGrid.innerHTML = '';
        const tables = data.data || data || [];
        
        if (Array.isArray(tables) && tables.length > 0) {
            tables.forEach(table => {
                const statusColor = table.status === 'available' ? '#27ae60' : table.status === 'occupied' ? '#e74c3c' : '#f39c12';
                const statusText = table.status === 'available' ? 'Tersedia' : table.status === 'occupied' ? 'Terisi' : 'Reservasi';
                const card = document.createElement('div');
                card.style.cssText = 'border: 2px solid ' + statusColor + '; padding: 20px; border-radius: 8px; background: ' + statusColor + '15; text-align: center; cursor: pointer; transition: all 0.3s ease;';
                
                card.onmouseover = function() {
                    this.style.transform = 'scale(1.05)';
                    this.style.boxShadow = '0 4px 12px rgba(0,0,0,0.15)';
                };
                
                card.onmouseout = function() {
                    this.style.transform = 'scale(1)';
                    this.style.boxShadow = 'none';
                };
                
                card.innerHTML = '<div style="font-size: 28px; font-weight: bold; margin-bottom: 10px;">🪑 Meja ' + (table.table_number || '?') + '</div>' +
                    '<div style="font-size: 12px; color: #666; margin-bottom: 8px;">Kapasitas: ' + (table.capacity || '?') + ' Orang</div>' +
                    '<div style="background: ' + statusColor + '; color: white; padding: 8px 12px; border-radius: 4px; font-size: 12px; font-weight: bold; margin-bottom: 10px;">' + statusText + '</div>' +
                    '<div style="display: flex; gap: 5px;"><button onclick="changeAdminTableStatus(' + (table.id || 0) + ', \'available\')" style="flex: 1; padding: 6px 8px; background: #27ae60; color: white; border: none; border-radius: 4px; font-size: 11px; cursor: pointer; font-weight: bold;">✓ Tersedia</button>' +
                    '<button onclick="changeAdminTableStatus(' + (table.id || 0) + ', \'occupied\')" style="flex: 1; padding: 6px 8px; background: #e74c3c; color: white; border: none; border-radius: 4px; font-size: 11px; cursor: pointer; font-weight: bold;">✗ Terisi</button></div>';
                
                tablesGrid.appendChild(card);
            });
        } else {
            tablesGrid.innerHTML = '<div style="grid-column: 1/-1; text-align: center; padding: 20px; color: #999;">Tidak ada meja</div>';
        }
    } catch (error) {
        console.error('Error loading tables:', error);
    }
}

// ======== MODAL FUNCTIONS ========
function openUserModal() {
    currentEditUserId = null;
    const modalTitle = document.getElementById('userModalTitle');
    if (modalTitle) modalTitle.textContent = 'Tambah User';
    
    document.getElementById('userUsername').value = '';
    document.getElementById('userName').value = '';
    document.getElementById('userPassword').value = '';
    document.getElementById('userRole').value = 'pelanggan';
    
    const userModal = document.getElementById('userModal');
    if (userModal) userModal.classList.add('active');
}

function closeUserModal() {
    const userModal = document.getElementById('userModal');
    if (userModal) userModal.classList.remove('active');
    currentEditUserId = null;
}

function openMenuModal() {
    currentEditMenuId = null;
    const modalTitle = document.getElementById('menuModalTitle');
    if (modalTitle) modalTitle.textContent = 'Tambah Menu';
    
    const menuForm = document.getElementById('menuForm');
    if (menuForm) menuForm.reset();
    
    const menuModal = document.getElementById('menuModal');
    if (menuModal) menuModal.classList.add('active');
}

function closeMenuModal() {
    const menuModal = document.getElementById('menuModal');
    if (menuModal) menuModal.classList.remove('active');
    currentEditMenuId = null;
}

function openPaymentModal() {
    currentEditPaymentId = null;
    const modalTitle = document.getElementById('paymentModalTitle');
    if (modalTitle) modalTitle.textContent = 'Tambah Metode Pembayaran';
    
    document.getElementById('paymentJenis').value = '';
    document.getElementById('paymentNama').value = '';
    document.getElementById('paymentNomor').value = '';
    document.getElementById('paymentPenerima').value = '';
    
    const paymentModal = document.getElementById('paymentModal');
    if (paymentModal) paymentModal.classList.add('active');
}

function closePaymentModal() {
    const paymentModal = document.getElementById('paymentModal');
    if (paymentModal) paymentModal.classList.remove('active');
    currentEditPaymentId = null;
}

async function submitUserForm(e) {
    e.preventDefault();

    const username = document.getElementById('userUsername').value.trim();
    const name = document.getElementById('userName').value.trim();
    const password = document.getElementById('userPassword').value.trim();
    const role = document.getElementById('userRole').value.trim();
    
    if (!username || !name || !role) {
        alert('Username, Nama, dan Role harus diisi!');
        return;
    }
    
    try {
        const url = currentEditUserId ? '/api/users/' + currentEditUserId : '/api/users';
        const method = currentEditUserId ? 'PUT' : 'POST';
        
        const body = { username: username, name: name, role: role };
        if (password) body.password = password;
        
        const response = await fetch(url, {
            method: method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        
        const data = await response.json();
        if (data.success) {
            closeUserModal();
            loadUsers();
        } else {
            alert('Error: ' + (data.message || 'Unknown error'));
        }
    } catch (error) {
        console.error('Error submitting user form:', error);
        alert('Error: ' + error.message);
    }
}

async function submitMenuForm(e) {
    e.preventDefault();

    const name = document.getElementById('menuName').value.trim();
    const category = document.getElementById('menuCategory').value.trim();
    const price = parseInt(document.getElementById('menuPrice').value) || 0;
    const description = document.getElementById('menuDesc').value.trim();
    const image = document.getElementById('menuImage').value.trim();
    const available = document.getElementById('menuAvailable').value;
    
    if (!name || !category || !price) {
        alert('Nama, Kategori, dan Harga harus diisi!');
        return;
    }
    
    try {
        const url = currentEditMenuId ? '/api/menu/' + currentEditMenuId : '/api/menu';
        const method = currentEditMenuId ? 'PUT' : 'POST';
        
        const response = await fetch(url, {
            method: method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: name,
                kategori: category,
                price: price,
                description: description,
                image_url: image,
                is_available: available
            })
        });
        
        const data = await response.json();
        if (data.success) {
            closeMenuModal();
            loadMenu();
        } else {
            alert('Error: ' + (data.message || 'Unknown error'));
        }
    } catch (error) {
        console.error('Error submitting menu form:', error);
        alert('Error: ' + error.message);
    }
}

async function deleteUser(userId) {
    if (!confirm('Apakah Anda yakin ingin menghapus user ini?')) return;

    try {
        const response = await fetch('/api/users/' + userId, { method: 'DELETE' });
        const data = await response.json();

        if (data.success) {
            loadUsers();
        } else {
            alert('Error: ' + (data.message || 'Unknown error'));
        }
    } catch (error) {
        console.error('Error deleting user:', error);
        alert('Error: ' + error.message);
    }
}

async function deleteMenu(menuId) {
    if (!confirm('Apakah Anda yakin ingin menghapus menu ini?')) return;

    try {
        const response = await fetch('/api/menu/' + menuId, { method: 'DELETE' });
        const data = await response.json();

        if (data.success) {
            loadMenu();
        } else {
            alert('Error: ' + (data.message || 'Unknown error'));
        }
    } catch (error) {
        console.error('Error deleting menu:', error);
        alert('Error: ' + error.message);
    }
}

function openAdminEditPaymentModal(id) {
    alert('Edit payment method: ' + id);
}

async function submitPaymentForm(e) {
    e.preventDefault();

    const jenis = document.getElementById('paymentJenis').value.trim();
    const nama = document.getElementById('paymentNama').value.trim();
    const nomor = document.getElementById('paymentNomor').value.trim();
    const penerima = document.getElementById('paymentPenerima').value.trim();
    
    if (!jenis || !nama || !nomor || !penerima) {
        alert('Semua field harus diisi!');
        return;
    }
    
    try {
        const url = currentEditPaymentId ? '/api/payment-methods/' + currentEditPaymentId : '/api/payment-methods';
        const method = currentEditPaymentId ? 'PUT' : 'POST';
        
        const body = {
            jenis_pembayaran: jenis,
            nama_metode: nama,
            nomor_rekening: nomor,
            penerima: penerima
        };
        
        const response = await fetch(url, {
            method: method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        
        const data = await response.json();
        if (data.success) {
            closePaymentModal();
            loadPaymentMethods();
            alert(currentEditPaymentId ? 'Metode pembayaran berhasil diupdate!' : 'Metode pembayaran berhasil ditambahkan!');
        } else {
            alert('Error: ' + (data.message || 'Unknown error'));
        }
    } catch (error) {
        console.error('Error submitting payment form:', error);
        alert('Error: ' + error.message);
    }
}

async function editPaymentMethod(id) {
    try {
        const response = await fetch('/api/payment-methods');
        const data = await response.json();
        const methods = data.data || data;
        
        const method = methods.find(m => m.id_payment === id);
        if (!method) {
            alert('Metode pembayaran tidak ditemukan');
            return;
        }
        
        currentEditPaymentId = id;
        const modalTitle = document.getElementById('paymentModalTitle');
        if (modalTitle) modalTitle.textContent = 'Edit Metode Pembayaran';
        
        document.getElementById('paymentJenis').value = method.jenis_pembayaran || '';
        document.getElementById('paymentNama').value = method.nama_metode || '';
        document.getElementById('paymentNomor').value = method.nomor_rekening || '';
        document.getElementById('paymentPenerima').value = method.penerima || '';
        
        const paymentModal = document.getElementById('paymentModal');
        if (paymentModal) paymentModal.classList.add('active');
    } catch (error) {
        console.error('Error loading payment method:', error);
        alert('Error: ' + error.message);
    }
}

async function deleteAdminPaymentMethod(id) {
    if (!confirm('Apakah Anda yakin ingin menghapus metode pembayaran ini?')) return;

    try {
        const response = await fetch('/api/payment-methods/' + id, { method: 'DELETE' });
        const data = await response.json();

        if (data.success) {
            loadPaymentMethods();
        } else {
            alert('Error: ' + (data.message || 'Unknown error'));
        }
    } catch (error) {
        console.error('Error deleting payment method:', error);
        alert('Error: ' + error.message);
    }
}

function editUser(userId) {
    alert('Edit user: ' + userId);
}

function editMenu(menuId) {
    alert('Edit menu: ' + menuId);
}

// logout() is defined in utils.js - imported globally

async function changeAdminTableStatus(tableId, newStatus) {
    try {
        const response = await fetch('/api/meja/' + tableId + '/status', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: newStatus })
        });
        
        const data = await response.json();
        if (data.success) {
            loadTableStatus();
            alert('Status meja berhasil diubah');
        } else {
            alert('Error: ' + (data.message || 'Unknown error'));
        }
    } catch (error) {
        console.error('Error changing table status:', error);
        alert('Error: ' + error.message);
    }
}
