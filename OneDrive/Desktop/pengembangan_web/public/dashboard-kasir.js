// Initialize
document.addEventListener('DOMContentLoaded', () => {
    checkSession();
    setupEventListeners();
    loadOrders();
    setInterval(loadOrders, 30000); // Refresh every 30 seconds
});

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

// Format payment method display
function formatPaymentMethodDisplay(method) {
    return {
        id: method.id_payment,
        nama: method.nama_metode,
        icon: method.icon || '💳',
        color: method.color || '#666',
        image: method.image_url || null,
        nomor: method.nomor_rekening || '-',
        penerima: method.penerima || '-',
        jenis: method.jenis_pembayaran || 'unknown',
        fallback: method.icon || '💳'
    };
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
        
        if (data.loggedIn && data.user.role === 'kasir') {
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

function setupEventListeners() {
    // Sidebar menu
    document.querySelectorAll('.sidebar a[data-menu]').forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const menu = e.currentTarget.dataset.menu;
            
            if (menu === 'logout') {
                logout();
                return;
            }

            // Update active menu
            document.querySelectorAll('.sidebar a').forEach(a => a.classList.remove('active'));
            e.currentTarget.classList.add('active');

            // Show/hide sections
            document.querySelectorAll('[id$="-section"]').forEach(section => {
                section.classList.add('hidden');
            });

            const sectionId = `${menu}-section`;
            const section = document.getElementById(sectionId);
            if (section) {
                section.classList.remove('hidden');
                
                // Load data with a slight delay to ensure DOM is ready
                setTimeout(() => {
                    if (menu === 'dashboard') {
                        loadOrders();
                    } else if (menu === 'completed') {
                        loadCompletedOrders();
                    } else if (menu === 'payment') {
                        loadPaymentMethods();
                    } else if (menu === 'history') {
                        loadOrderHistory();
                    } else if (menu === 'tables') {
                        loadKasirTableStatus();
                    }
                }, 100);
            }
        });
    });

    document.getElementById('logoutBtn').addEventListener('click', logout);
}

async function loadOrders() {
    try {
        const response = await fetch('/api/orders');
        const data = await response.json();
        
        let orders = data.data || data;
        if (!Array.isArray(orders)) {
            orders = [];
        }
        
        // Filter pending orders for kasir
        const pendingOrders = orders.filter(o => o.status === 'pending');

        const container = document.getElementById('pendingOrders');
        container.innerHTML = '';

        document.getElementById('pendingCount').textContent = pendingOrders.length;

        if (pendingOrders.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <i class="fas fa-inbox"></i>
                    <p>Tidak ada pesanan tertunda</p>
                </div>
            `;
            return;
        }

        let totalToday = 0;
        pendingOrders.forEach(order => {
            totalToday += order.total_price || 0;
            const card = createOrderCard(order);
            container.appendChild(card);
        });

        document.getElementById('totalToday').textContent = formatCurrency(totalToday);

    } catch (error) {
        console.error('Error loading orders:', error);
        showMessage('Error memuat pesanan', 'error');
    }
}

async function loadCompletedOrders() {
    try {
        const response = await fetch('/api/orders/completed/list');
        let data = await response.json();
        
        let orders = data.data || data || [];
        if (!Array.isArray(orders)) {
            orders = [];
        }

        const container = document.getElementById('completedOrders');
        container.innerHTML = '';

        if (orders.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <i class="fas fa-archive"></i>
                    <p>Tidak ada pesanan selesai</p>
                </div>
            `;
            return;
        }

        orders.forEach(order => {
            const card = createOrderCard(order);
            container.appendChild(card);
        });

    } catch (error) {
        console.error('Error loading completed orders:', error);
    }
}

function createOrderCard(order) {
    const card = document.createElement('div');
    card.className = `order-card ${order.status}`;
    
    const time = new Date(order.created_at);
    const timeStr = time.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const dateStr = time.toLocaleDateString('id-ID');

    let actionButtons = '';
    if (order.status === 'pending') {
        actionButtons = `
            <button class="btn btn-success" onclick="markCompleted(${order.id})">
                <i class="fas fa-check"></i> Selesai
            </button>
            <button class="btn btn-danger" onclick="cancelOrder(${order.id})">
                <i class="fas fa-times"></i> Batalkan
            </button>
            <button class="btn btn-info" onclick="printReceipt(${order.id})">
                <i class="fas fa-print"></i> Cetak
            </button>
        `;
    } else {
        actionButtons = `
            <button class="btn btn-info" onclick="printReceipt(${order.id})">
                <i class="fas fa-print"></i> Cetak Ulang
            </button>
        `;
    }

    card.innerHTML = `
        <div class="order-header">
            <div>
                <div class="order-id">#${order.id}</div>
                <div class="order-time">${dateStr} ${timeStr}</div>
            </div>
            <span class="status-badge badge-${order.status}">${getStatusText(order.status)}</span>
        </div>
        
        <div class="order-customer">
            👤 ${order.customer_name || order.username}
        </div>
        
        <div class="order-items" id="items-${order.id}">
            <div style="text-align: center; padding: 20px; color: #999;">Memuat items...</div>
        </div>
        
        <div class="order-total">
            Total: ${formatCurrency(order.total_price)}
        </div>
        
        <div class="order-actions">
            ${actionButtons}
        </div>
    `;

    // Load order items
    loadOrderItems(order.id);

    return card;
}

async function loadOrderItems(orderId) {
    try {
        const response = await fetch(`/api/orders/${orderId}/items`);
        const data = await response.json();

        const itemsContainer = document.getElementById(`items-${orderId}`);
        itemsContainer.innerHTML = '';

        const items = data.data || data.items || [];
        if (items && items.length > 0) {
            items.forEach(item => {
                const itemRow = document.createElement('div');
                itemRow.className = 'item-row';
                const itemTotal = (item.price || 0) * (item.quantity || 1);
                itemRow.innerHTML = `
                    <span>${item.menu_name} x${item.quantity}</span>
                    <span>${formatCurrency(itemTotal)}</span>
                `;
                itemsContainer.appendChild(itemRow);
            });
        } else {
            itemsContainer.innerHTML = '<div style="text-align: center; color: #999; padding: 10px;">Tidak ada item</div>';
        }
    } catch (error) {
        console.error('Error loading order items:', error);
    }
}

async function markCompleted(orderId) {
    if (!confirm('Tandai pesanan ini sebagai selesai?')) return;

    try {
        const response = await fetch(`/api/orders/${orderId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'completed' })
        });

        const data = await response.json();

        if (data.success) {
            showMessage('Pesanan berhasil ditandai selesai', 'success');
            loadOrders();
        } else {
            showMessage(data.message, 'error');
        }
    } catch (error) {
        console.error('Error marking order complete:', error);
        showMessage('Error mengubah status pesanan', 'error');
    }
}

async function cancelOrder(orderId) {
    if (!confirm('Batalkan pesanan ini? Aksi ini tidak dapat dibatalkan.')) return;

    try {
        const response = await fetch(`/api/orders/${orderId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'cancelled' })
        });

        const data = await response.json();

        if (data.success) {
            showMessage('Pesanan berhasil dibatalkan', 'success');
            loadOrders();
        } else {
            showMessage(data.message, 'error');
        }
    } catch (error) {
        console.error('Error cancelling order:', error);
        showMessage('Error membatalkan pesanan', 'error');
    }
}

async function printReceipt(orderId) {
    try {
        const response = await fetch(`/api/orders/${orderId}`);
        const data = await response.json();

        if (data.success) {
            const items = (data.data && data.data.items) || data.items || [];
            const order = (data.data && data.data.order) || data.order;

            let receipt = `
╔════════════════════════════════════╗
║        KAFE BHINNEKA              ║
║         NOTA PESANAN              ║
╚════════════════════════════════════╝

No. Pesanan  : #${orderId}
Tanggal      : ${new Date(order.created_at).toLocaleDateString('id-ID')}
Waktu        : ${new Date(order.created_at).toLocaleTimeString('id-ID')}
Pelanggan    : ${order.customer_name || order.username || 'Guest'}

────────────────────────────────────
ITEM PESANAN
────────────────────────────────────
`;

            let total = 0;
            items.forEach(item => {
                const itemTotal = (item.price || 0) * (item.quantity || 1);
                total += itemTotal;
                receipt += `${item.menu_name}
  ${item.quantity}x @ ${formatCurrencyPlain(item.price || 0)} = ${formatCurrencyPlain(itemTotal)}

`;
            });

            receipt += `────────────────────────────────────
TOTAL                : ${formatCurrencyPlain(total)}
────────────────────────────────────

Status  : ${getStatusText(order.status).toUpperCase()}

        Terima Kasih Telah Berkunjung!

════════════════════════════════════`;

            // Print using browser print
            const printWindow = window.open('', '', 'height=600,width=800');
            printWindow.document.write(`
                <html>
                <head>
                    <title>Cetak Struk - Order #${orderId}</title>
                    <style>
                        body {
                            font-family: 'Courier New', monospace;
                            white-space: pre;
                            margin: 20px;
                        }
                    </style>
                </head>
                <body>
                    ${receipt}
                </body>
                </html>
            `);
            printWindow.document.close();
            
            setTimeout(() => {
                printWindow.print();
                printWindow.close();
            }, 250);
        }
    } catch (error) {
        console.error('Error printing receipt:', error);
        showMessage('Error mencetak struk', 'error');
    }
}

async function refreshOrders() {
    showMessage('Menyegarkan data...', 'success');
    await loadOrders();
}

// Utility functions

// Load payment methods for settings with categorization
async function loadPaymentMethods() {
    try {
        const response = await fetch('/api/payment-methods');
        const data = await response.json();
        
        const container = document.getElementById('paymentMethodsList');
        container.innerHTML = '';
        
        const methods = data.data || data;
        if (methods && Array.isArray(methods)) {
            // Categorize payment methods
            const categories = {
                'tunai': { label: 'Tunai', icon: '💵', color: '#27ae60', bg: '#e8f8f5', methods: [] },
                'bank_transfer': { label: 'Bank', icon: '🏦', color: '#3498db', bg: '#eaf2f8', methods: [] },
                'e_wallet': { label: 'E-Wallet', icon: '📱', color: '#9b59b6', bg: '#f4ecf7', methods: [] },
                'qris': { label: 'QRIS', icon: '📲', color: '#e67e22', bg: '#fdf6e9', methods: [] }
            };

            // Map payment methods to categories
            methods.forEach(method => {
                const jenis = (method.jenis_pembayaran || '').toLowerCase().trim();
                
                if (jenis === 'tunai') {
                    categories['tunai'].methods.push(method);
                } else if (jenis.includes('bank')) {
                    categories['bank_transfer'].methods.push(method);
                } else if (jenis === 'qris') {
                    categories['qris'].methods.push(method);
                } else {
                    categories['e_wallet'].methods.push(method);
                }
            });

            // Create header with add button
            const headerDiv = document.createElement('div');
            headerDiv.style.cssText = `
                display: flex;
                justify-content: space-between;
                align-items: center;
                margin-bottom: 20px;
                padding-bottom: 15px;
                border-bottom: 3px solid #f0f0f0;
            `;
            headerDiv.innerHTML = `
                <h3 style="margin: 0; color: #333; font-size: 18px; font-weight: 600;">Metode Pembayaran</h3>
                <button onclick="openKasirAddPaymentModal()" style="padding: 10px 15px; background: #27ae60; color: white; border: none; border-radius: 5px; cursor: pointer; font-weight: bold;">
                    <i class="fas fa-plus"></i> Tambah Metode
                </button>
            `;
            container.appendChild(headerDiv);
            
            // Create horizontal menu tabs
            const tabsContainer = document.createElement('div');
            tabsContainer.style.cssText = `
                display: flex;
                align-items: center;
                gap: 2px;
                margin-bottom: 20px;
                background: #f5f5f5;
                border-radius: 8px;
                padding: 8px;
                border: 2px solid #ddd;
            `;
            
            // First tab - "Pilih Metode"
            const selectTab = document.createElement('button');
            selectTab.textContent = 'Pilih Metode';
            selectTab.style.cssText = `
                padding: 10px 15px;
                background: #333;
                color: white;
                border: none;
                border-radius: 6px;
                cursor: pointer;
                font-weight: 600;
                font-size: 13px;
            `;
            selectTab.disabled = true;
            tabsContainer.appendChild(selectTab);
            
            // Separator
            const separator = document.createElement('div');
            separator.style.cssText = 'width: 1px; height: 25px; background: #ccc; margin: 0 5px;';
            tabsContainer.appendChild(separator);
            
            // Category tabs
            const categoryKeys = ['bank_transfer', 'e_wallet', 'qris', 'tunai'];
            let activeCategory = 'bank_transfer';
            
            categoryKeys.forEach((key, idx) => {
                const category = categories[key];
                const tab = document.createElement('button');
                tab.innerHTML = `${category.icon} ${category.label}`;
                tab.dataset.category = key;
                tab.style.cssText = `
                    padding: 10px 14px;
                    background: ${idx === 0 ? category.color : 'transparent'};
                    color: ${idx === 0 ? 'white' : category.color};
                    border: 2px solid ${category.color};
                    border-radius: 6px;
                    cursor: pointer;
                    font-weight: 600;
                    font-size: 13px;
                    transition: all 0.3s ease;
                    flex: 1;
                    text-align: center;
                `;
                
                tab.addEventListener('click', () => {
                    // Update all tabs
                    document.querySelectorAll('[data-category]').forEach(t => {
                        const catColor = categories[t.dataset.category].color;
                        t.style.background = 'transparent';
                        t.style.color = catColor;
                    });
                    
                    // Highlight clicked tab
                    tab.style.background = category.color;
                    tab.style.color = 'white';
                    activeCategory = key;
                    
                    // Show/hide payment method sections
                    document.querySelectorAll('[data-payment-category]').forEach(section => {
                        section.style.display = 'none';
                    });
                    document.getElementById(`payment-${key}`).style.display = 'grid';
                });
                
                tabsContainer.appendChild(tab);
            });
            
            container.appendChild(tabsContainer);
            
            // Create category sections with compact grid
            categoryKeys.forEach((key, index) => {
                const category = categories[key];
                const section = document.createElement('div');
                section.id = `payment-${key}`;
                section.setAttribute('data-payment-category', key);
                section.style.cssText = `
                    display: ${index === 0 ? 'grid' : 'none'};
                    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
                    gap: 12px;
                    margin-bottom: 15px;
                `;
                
                if (category.methods.length === 0) {
                    section.innerHTML = `<div style="grid-column: 1/-1; text-align: center; padding: 30px 20px; color: #999; background: #f9f9f9; border-radius: 8px; border: 2px dashed #ddd;">
                        <i class="fas fa-inbox" style="font-size: 28px; margin-bottom: 10px; color: #ccc;"></i>
                        <p style="margin: 0; font-size: 12px;">Tidak ada metode ${category.label}</p>
                    </div>`;
                } else {
                    category.methods.forEach(method => {
                        const methodDisplay = formatPaymentMethodDisplay(method);
                        const card = document.createElement('div');
                        card.style.cssText = `
                            border: 2px solid ${category.color};
                            padding: 12px;
                            border-radius: 8px;
                            background: ${category.bg};
                            cursor: pointer;
                            transition: all 0.3s ease;
                            display: flex;
                            flex-direction: column;
                            align-items: center;
                            gap: 8px;
                            min-height: 160px;
                            justify-content: center;
                        `;
                        
                        card.onmouseover = () => {
                            card.style.boxShadow = `0 6px 16px ${category.color}30`;
                            card.style.transform = 'translateY(-2px)';
                        };
                        
                        card.onmouseout = () => {
                            card.style.boxShadow = '0 2px 6px rgba(0,0,0,0.08)';
                            card.style.transform = 'translateY(0)';
                        };
                        
                        // Logo container - Show image or fallback
                        const logoContainer = document.createElement('div');
                        logoContainer.style.cssText = `
                            width: 60px;
                            height: 60px;
                            display: flex;
                            align-items: center;
                            justify-content: center;
                            background: white;
                            border-radius: 8px;
                            border: 1px solid ${category.color}30;
                            overflow: hidden;
                        `;
                        
                        // Try to use image, fallback to icon
                        if (methodDisplay.image) {
                            const img = document.createElement('img');
                            img.src = methodDisplay.image;
                            img.style.cssText = 'width: 100%; height: 100%; object-fit: contain; padding: 4px;';
                            img.onerror = () => {
                                img.style.display = 'none';
                                const fallbackIcon = document.createElement('span');
                                fallbackIcon.style.cssText = `font-size: 32px; line-height: 1;`;
                                fallbackIcon.textContent = methodDisplay.fallback;
                                logoContainer.innerHTML = '';
                                logoContainer.appendChild(fallbackIcon);
                            };
                            logoContainer.appendChild(img);
                        } else {
                            const fallbackIcon = document.createElement('span');
                            fallbackIcon.style.cssText = `font-size: 32px; line-height: 1;`;
                            fallbackIcon.textContent = methodDisplay.fallback;
                            logoContainer.appendChild(fallbackIcon);
                        }
                        
                        const nameLabel = document.createElement('div');
                        nameLabel.style.cssText = `
                            font-weight: 700;
                            font-size: 13px;
                            color: ${category.color};
                            text-align: center;
                            white-space: nowrap;
                            overflow: hidden;
                            text-overflow: ellipsis;
                            width: 100%;
                        `;
                        nameLabel.textContent = methodDisplay.nama;
                        
                        // Display nomor if available
                        const nomorLabel = document.createElement('div');
                        nomorLabel.style.cssText = `
                            font-weight: 600;
                            font-size: 10px;
                            color: #666;
                            text-align: center;
                            white-space: nowrap;
                            overflow: hidden;
                            text-overflow: ellipsis;
                            width: 100%;
                            font-family: monospace;
                        `;
                        if (methodDisplay.nomor && methodDisplay.nomor !== '-') {
                            nomorLabel.textContent = methodDisplay.nomor;
                        } else {
                            nomorLabel.style.display = 'none';
                        }
                        
                        // Display penerima if available
                        const penerimaLabel = document.createElement('div');
                        penerimaLabel.style.cssText = `
                            font-weight: 600;
                            font-size: 10px;
                            color: #555;
                            text-align: center;
                            white-space: nowrap;
                            overflow: hidden;
                            text-overflow: ellipsis;
                            width: 100%;
                        `;
                        if (methodDisplay.penerima && methodDisplay.penerima !== '-') {
                            penerimaLabel.textContent = methodDisplay.penerima;
                        } else {
                            penerimaLabel.style.display = 'none';
                        }
                        
                        const btnGroup = document.createElement('div');
                        btnGroup.style.cssText = 'display: flex; gap: 4px; margin-top: 6px; width: 100%;';
                        btnGroup.innerHTML = `
                            <button onclick="openKasirEditPaymentModal(${method.id_payment})" 
                                    style="flex: 1; padding: 6px 4px; background: ${category.color}; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: 600;">
                                <i class="fas fa-edit"></i> Edit
                            </button>
                            <button onclick="deleteKasirPaymentMethod(${method.id_payment})" 
                                    style="flex: 1; padding: 6px 4px; background: #e74c3c; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: 600;">
                                <i class="fas fa-trash"></i> Hapus
                            </button>
                        `;
                        
                        card.appendChild(logoContainer);
                        card.appendChild(nameLabel);
                        if (methodDisplay.nomor && methodDisplay.nomor !== '-') {
                            card.appendChild(nomorLabel);
                        }
                        if (methodDisplay.penerima && methodDisplay.penerima !== '-') {
                            card.appendChild(penerimaLabel);
                        }
                        card.appendChild(btnGroup);
                        section.appendChild(card);
                    });
                }
                
                container.appendChild(section);
            });
        }
    } catch (error) {
        console.error('Error loading payment methods:', error);
        const container = document.getElementById('paymentMethodsList');
        container.innerHTML = '<div style="color: #e74c3c; padding: 20px; text-align: center;">Error loading payment methods</div>';
    }
}

// Update payment method
async function updatePaymentMethod(id) {
    try {
        const nomor = document.getElementById(`nomor_${id}`).value;
        const penerima = document.getElementById(`penerima_${id}`).value;
        
        const response = await fetch(`/api/payment-methods/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nomor_rekening: nomor, penerima: penerima })
        });
        
        const data = await response.json();
        if (data.success) {
            showMessage('Metode pembayaran berhasil diupdate!', 'success');
            loadPaymentMethods();
        } else {
            showMessage('Gagal mengupdate metode pembayaran', 'error');
        }
    } catch (error) {
        console.error('Error updating payment method:', error);
        showMessage('Error mengupdate metode pembayaran', 'error');
    }
}

async function editKasirPaymentMethod(id) {
    try {
        const response = await fetch('/api/payment-methods');
        const data = await response.json();
        const methods = data.data || data;
        const method = methods.find(m => m.id_payment === id);
        
        if (!method) return;
        
        const newNomor = prompt('Nomor Rekening/Telepon:', method.nomor_rekening || '');
        if (newNomor === null) return;
        
        const newPenerima = prompt('Nama Penerima:', method.penerima || '');
        if (newPenerima === null) return;
        
        const response2 = await fetch(`/api/payment-methods/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nomor_rekening: newNomor, penerima: newPenerima })
        });
        
        const result = await response2.json();
        if (result.success) {
            showMessage('Metode pembayaran berhasil diupdate!', 'success');
            loadPaymentMethods();
        } else {
            showMessage('Gagal mengupdate metode pembayaran', 'error');
        }
    } catch (error) {
        console.error('Error editing payment method:', error);
        showMessage('Error mengupdate metode pembayaran', 'error');
    }
}

async function deleteKasirPaymentMethod(id) {
    if (!confirm('Apakah Anda yakin ingin menghapus metode pembayaran ini?')) return;
    
    try {
        const response = await fetch(`/api/payment-methods/${id}`, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' }
        });
        
        const data = await response.json();
        if (data.success) {
            showMessage('Metode pembayaran berhasil dihapus!', 'success');
            loadPaymentMethods();
        } else {
            showMessage('Gagal menghapus metode pembayaran', 'error');
        }
    } catch (error) {
        console.error('Error deleting payment method:', error);
        showMessage('Error menghapus metode pembayaran', 'error');
    }
}

function openKasirAddPaymentModal() {
    const modal = document.createElement('div');
    modal.id = 'kasirAddPaymentModal';
    modal.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: rgba(0,0,0,0.5);
        display: flex;
        justify-content: center;
        align-items: center;
        z-index: 1000;
    `;
    
    const form = document.createElement('div');
    form.style.cssText = `
        background: white;
        padding: 30px;
        border-radius: 10px;
        width: 90%;
        max-width: 400px;
        box-shadow: 0 5px 25px rgba(0,0,0,0.3);
    `;
    
    form.innerHTML = `
        <h2 style="margin-top: 0; color: #333; text-align: center;">Tambah Metode Pembayaran</h2>
        <div style="margin-bottom: 15px;">
            <label style="display: block; font-weight: bold; color: #333; margin-bottom: 5px;">Nama Metode</label>
            <input type="text" id="kasirNewPaymentName" placeholder="Cth: BCA, OVO, GoPay" style="width: 100%; padding: 10px; border: 1px solid #ddd; border-radius: 5px; box-sizing: border-box; font-size: 14px;">
        </div>
        <div style="margin-bottom: 15px;">
            <label style="display: block; font-weight: bold; color: #333; margin-bottom: 5px;">Kategori</label>
            <select id="kasirNewPaymentCategory" style="width: 100%; padding: 10px; border: 1px solid #ddd; border-radius: 5px; box-sizing: border-box; font-size: 14px;">
                <option value="">Pilih Kategori</option>
                <option value="tunai">Tunai</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="e_wallet">E-Wallet</option>
                <option value="qris">QRIS</option>
            </select>
        </div>
        <div style="margin-bottom: 15px;">
            <label style="display: block; font-weight: bold; color: #333; margin-bottom: 5px;">Nomor/Telepon</label>
            <input type="text" id="kasirNewPaymentNomor" placeholder="Cth: 1234567890" style="width: 100%; padding: 10px; border: 1px solid #ddd; border-radius: 5px; box-sizing: border-box; font-size: 14px;">
        </div>
        <div style="margin-bottom: 20px;">
            <label style="display: block; font-weight: bold; color: #333; margin-bottom: 5px;">Nama Penerima</label>
            <input type="text" id="kasirNewPaymentPenerima" placeholder="Cth: Satya Cafe" style="width: 100%; padding: 10px; border: 1px solid #ddd; border-radius: 5px; box-sizing: border-box; font-size: 14px;">
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
            <button onclick="addKasirNewPaymentMethod()" style="padding: 10px; background: #27ae60; color: white; border: none; border-radius: 5px; cursor: pointer; font-weight: bold; font-size: 14px;">
                <i class="fas fa-save"></i> Simpan
            </button>
            <button onclick="closeKasirAddPaymentModal()" style="padding: 10px; background: #95a5a6; color: white; border: none; border-radius: 5px; cursor: pointer; font-weight: bold; font-size: 14px;">
                <i class="fas fa-times"></i> Batal
            </button>
        </div>
    `;
    
    modal.appendChild(form);
    modal.addEventListener('click', (e) => {
        if (e.target === modal) closeKasirAddPaymentModal();
    });
    document.body.appendChild(modal);
}

function closeKasirAddPaymentModal() {
    const modal = document.getElementById('kasirAddPaymentModal');
    if (modal) modal.remove();
}

async function addKasirNewPaymentMethod() {
    const name = document.getElementById('kasirNewPaymentName').value.trim();
    const category = document.getElementById('kasirNewPaymentCategory').value.trim();
    const nomor = document.getElementById('kasirNewPaymentNomor').value.trim();
    const penerima = document.getElementById('kasirNewPaymentPenerima').value.trim();
    
    if (!name || !category) {
        alert('Nama dan kategori harus diisi!');
        return;
    }
    
    try {
        const response = await fetch('/api/payment-methods', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                nama_metode: name,
                jenis_pembayaran: category,
                nomor_rekening: nomor,
                penerima: penerima
            })
        });
        
        const data = await response.json();
        if (data.success) {
            showMessage('Metode pembayaran berhasil ditambahkan!', 'success');
            closeKasirAddPaymentModal();
            loadPaymentMethods();
        } else {
            alert('Gagal menambahkan metode pembayaran: ' + (data.message || 'Unknown error'));
        }
    } catch (error) {
        console.error('Error adding payment method:', error);
        alert('Error menambahkan metode pembayaran');
    }
}

// Load order history
async function loadOrderHistory() {
    try {
        const response = await fetch('/api/orders/completed/list');
        let data = await response.json();
        
        let orders = data.data || data || [];
        if (!Array.isArray(orders)) {
            orders = [];
        }
        
        const tbody = document.getElementById('historyList');
        tbody.innerHTML = '';
        
        if (orders.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="padding: 20px; text-align: center;">Tidak ada riwayat pesanan</td></tr>';
            return;
        }
        
        orders.forEach(order => {
            const row = document.createElement('tr');
            row.style.borderBottom = '1px solid #ddd';
            
            const statusColor = order.status === 'completed' ? '#27ae60' : order.status === 'cancelled' ? '#e74c3c' : '#f39c12';
            
            row.innerHTML = `
                <td style="padding: 10px;">${order.order_number || order.id}</td>
                <td style="padding: 10px;">${order.customer_name || 'Guest'}</td>
                <td style="padding: 10px;">${order.table_number || '-'}</td>
                <td style="padding: 10px; text-align: right;">${formatCurrency(order.total_price || 0)}</td>
                <td style="padding: 10px;"><span style="background: ${statusColor}; color: white; padding: 4px 8px; border-radius: 4px; font-size: 12px;">${getStatusText(order.status)}</span></td>
                <td style="padding: 10px;">
                    <button onclick="printOrder(${order.id})" style="padding: 5px 10px; background: #3498db; color: white; border: none; border-radius: 4px; cursor: pointer;">
                        <i class="fas fa-print"></i> Print
                    </button>
                </td>
            `;
            tbody.appendChild(row);
        });
    } catch (error) {
        console.error('Error loading order history:', error);
        const tbody = document.getElementById('historyList');
        tbody.innerHTML = '<tr><td colspan="6" style="padding: 20px; text-align: center;">Error memuat riwayat</td></tr>';
    }
}

// Load kasir table status
async function loadKasirTableStatus() {
    try {
        const response = await fetch('/api/meja');
        const data = await response.json();
        
        const container = document.getElementById('kasirTablesGrid');
        container.innerHTML = '';
        
        const tables = data.data || data || [];
        if (Array.isArray(tables) && tables.length > 0) {
            tables.forEach(table => {
                const card = document.createElement('div');
                const statusColor = table.status === 'available' ? '#27ae60' : table.status === 'occupied' ? '#e74c3c' : '#f39c12';
                const statusText = table.status === 'available' ? 'Tersedia' : table.status === 'occupied' ? 'Terisi' : 'Reservasi';
                
                card.style.cssText = `
                    border: 2px solid ${statusColor};
                    padding: 20px;
                    border-radius: 8px;
                    text-align: center;
                    background: ${statusColor}15;
                    cursor: pointer;
                    transition: all 0.3s ease;
                `;
                
                card.onmouseover = () => {
                    card.style.transform = 'scale(1.05)';
                    card.style.boxShadow = '0 4px 12px rgba(0,0,0,0.15)';
                };
                
                card.onmouseout = () => {
                    card.style.transform = 'scale(1)';
                    card.style.boxShadow = 'none';
                };
                
                card.innerHTML = `
                    <div style="font-size: 28px; font-weight: bold; margin-bottom: 10px;">🪑 Meja ${table.table_number}</div>
                    <div style="font-size: 12px; color: #666; margin-bottom: 8px;">Kapasitas: ${table.capacity} Orang</div>
                    <div style="background: ${statusColor}; color: white; padding: 8px 12px; border-radius: 4px; font-size: 12px; font-weight: bold; margin-bottom: 10px;">
                        ${statusText}
                    </div>
                    <div style="display: flex; gap: 5px; margin-top: 10px;">
                        <button onclick="changeKasirTableStatus(${table.id}, 'available')" style="flex: 1; padding: 6px 8px; background: #27ae60; color: white; border: none; border-radius: 4px; font-size: 11px; cursor: pointer; font-weight: bold;">✓ Tersedia</button>
                        <button onclick="changeKasirTableStatus(${table.id}, 'occupied')" style="flex: 1; padding: 6px 8px; background: #e74c3c; color: white; border: none; border-radius: 4px; font-size: 11px; cursor: pointer; font-weight: bold;">✗ Terisi</button>
                    </div>
                `;
                
                card.addEventListener('click', (e) => {
                    if (e.target.tagName !== 'BUTTON') {
                        changeKasirTableStatus(table.id, table.status === 'available' ? 'occupied' : 'available');
                    }
                });
                
                container.appendChild(card);
            });
        } else {
            container.innerHTML = '<div style="text-align: center; padding: 40px; grid-column: 1/-1;">Tidak ada data meja</div>';
        }
    } catch (error) {
        console.error('Error loading table status:', error);
    }
}

// Change kasir table status with button
async function changeKasirTableStatus(tableId, newStatus) {
    try {
        const response = await fetch(`/api/meja/${tableId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: newStatus })
        });
        
        const data = await response.json();
        if (data.success) {
            loadKasirTableStatus();
            showMessage(`Status meja berhasil diubah menjadi ${newStatus === 'available' ? 'Tersedia' : 'Terisi'}`, 'success');
        } else {
            showMessage('Gagal mengubah status meja', 'error');
        }
    } catch (error) {
        console.error('Error changing table status:', error);
        showMessage('Error mengubah status meja', 'error');
    }
}

// Auto-refresh table status every 1 minute
setInterval(() => {
    const tablesSection = document.getElementById('tables-section');
    if (tablesSection && !tablesSection.classList.contains('hidden')) {
        loadKasirTableStatus();
    }
}, 60000);

// Auto-refresh completed orders every 30 seconds when section is active
setInterval(() => {
    const completedSection = document.getElementById('completed-section');
    if (completedSection && !completedSection.classList.contains('hidden')) {
        loadCompletedOrders();
    }
}, 30000);

// Auto-refresh order history every 30 seconds when section is active
setInterval(() => {
    const historySection = document.getElementById('history-section');
    if (historySection && !historySection.classList.contains('hidden')) {
        loadOrderHistory();
    }
}, 30000);

// Print order with items
async function printOrder(orderId) {
    try {
        const response = await fetch(`/api/orders/${orderId}`);
        const data = await response.json();
        
        if (!data.success) {
            showMessage('Gagal mengambil data pesanan', 'error');
            return;
        }
        
        const order = data.data.order;
        const items = data.data.items;
        
        // Create print window
        const printWindow = window.open('', '', 'height=600,width=800');
        let html = `
            <!DOCTYPE html>
            <html>
            <head>
                <title>Struk Pembelian - ${order.order_number}</title>
                <style>
                    body { font-family: 'Courier New', monospace; width: 400px; margin: 0 auto; padding: 20px; }
                    .header { text-align: center; border-bottom: 2px solid #000; padding-bottom: 10px; margin-bottom: 20px; }
                    .header h2 { margin: 0; font-size: 18px; }
                    .header p { margin: 5px 0; font-size: 12px; color: #666; }
                    .order-info { font-size: 12px; margin-bottom: 15px; }
                    .order-info p { margin: 3px 0; }
                    table { width: 100%; border-collapse: collapse; margin: 15px 0; }
                    th { text-align: left; border-bottom: 1px solid #000; padding: 8px 0; font-size: 12px; font-weight: bold; }
                    td { padding: 8px 0; font-size: 12px; border-bottom: 1px solid #ddd; }
                    .total { font-weight: bold; font-size: 14px; }
                    .footer { text-align: center; margin-top: 20px; font-size: 12px; border-top: 2px solid #000; padding-top: 10px; }
                </style>
            </head>
            <body>
                <div class="header">
                    <h2>🍽️ SATYA CAFE</h2>
                    <p>Struk Pembelian</p>
                </div>
                
                <div class="order-info">
                    <p><strong>No. Pesanan:</strong> ${order.order_number}</p>
                    <p><strong>Pelanggan:</strong> ${order.customer_name || 'Guest'}</p>
                    <p><strong>Meja:</strong> ${order.table_number || '-'}</p>
                    <p><strong>Metode:</strong> ${order.payment_method}</p>
                    <p><strong>Tanggal:</strong> ${new Date(order.created_at).toLocaleString('id-ID')}</p>
                </div>
                
                <table>
                    <thead>
                        <tr>
                            <th style="width: 50%;">Item</th>
                            <th style="width: 15%;">Qty</th>
                            <th style="width: 35%; text-align: right;">Subtotal</th>
                        </tr>
                    </thead>
                    <tbody>
        `;
        
        items.forEach(item => {
            const subtotal = item.quantity * item.price;
            html += `
                        <tr>
                            <td>${item.menu_name}</td>
                            <td>${item.quantity}</td>
                            <td style="text-align: right;">${formatCurrency(subtotal)}</td>
                        </tr>
            `;
        });
        
        html += `
                    </tbody>
                </table>
                
                <div style="border-top: 1px solid #000; padding-top: 10px; text-align: right;">
                    <p class="total">TOTAL: ${formatCurrency(order.total_price)}</p>
                </div>
                
                <div class="footer">
                    <p>Terima kasih telah berkunjung!</p>
                    <p>Selamat menikmati 😊</p>
                </div>
            </body>
            </html>
        `;
        
        printWindow.document.write(html);
        printWindow.document.close();
        printWindow.print();
    } catch (error) {
        console.error('Error printing order:', error);
        showMessage('Error saat print', 'error');
    }
}
