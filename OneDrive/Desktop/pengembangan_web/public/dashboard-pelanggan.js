// Global state
let cart = [];
let allMenus = [];
let selectedCategory = 'all';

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

// Format currency without symbol for internal use
function formatCurrencyPlain(value) {
    if (typeof value !== 'number' || value < 0) return '0';
    return new Intl.NumberFormat('id-ID', {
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

// Sanitize menu name to filename
function getMenuImagePath(menuName) {
    const filename = menuName
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9-]/g, '')
        .substring(0, 50);
    return `/images/menu/${filename}.jpg`;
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
            document.getElementById('username').textContent = `Selamat datang, ${data.user.username}`;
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
    checkSession();
    setupEventListeners();
    loadMenus();
    loadPaymentMethods();
    loadAvailableTables();
    loadCartFromStorage();
});

// checkSession() is defined in utils.js - imported globally
// Customize greeting text if needed by overriding after call

async function loadAvailableTables() {
    try {
        const response = await fetch('/api/meja');
        const data = await response.json();
        
        const tableSelect = document.getElementById('tableNumber');
        tableSelect.innerHTML = '<option value="">Pilih Meja (Opsional)</option>';
        
        if (data.success && data.data && Array.isArray(data.data)) {
            data.data.forEach(table => {
                const option = document.createElement('option');
                option.value = table.nomor_meja || table.table_number;
                const status = table.status === 'available' ? '✓' : '✗';
                option.textContent = `Meja ${table.nomor_meja || table.table_number} (${status})`;
                option.disabled = table.status !== 'available';
                tableSelect.appendChild(option);
            });
        }
    } catch (error) {
        console.error('Error loading tables:', error);
    }
}

function setupEventListeners() {
    // Cart and navigation
    document.getElementById('cartIcon').addEventListener('click', toggleCart);
    document.getElementById('cartClose').addEventListener('click', closeCart);
    document.getElementById('checkoutBtn').addEventListener('click', openCheckout);
    document.getElementById('closeCheckoutModal').addEventListener('click', closeCheckout);
    document.getElementById('cancelCheckoutBtn').addEventListener('click', closeCheckout);
    document.getElementById('checkoutForm').addEventListener('submit', submitCheckout);
    document.getElementById('logoutBtn').addEventListener('click', logout);
    
    // Order type handler
    const orderTypeSelect = document.getElementById('orderType');
    const tableNumberSelect = document.getElementById('tableNumber');
    if (orderTypeSelect) {
        orderTypeSelect.addEventListener('change', function() {
            // Enable table selection only for dine_in
            if (tableNumberSelect) {
                tableNumberSelect.disabled = this.value !== 'dine_in';
                if (this.value !== 'dine_in') {
                    tableNumberSelect.value = '';
                }
            }
        });
    }

    // Close modal on outside click
    document.getElementById('checkoutModal').addEventListener('click', (e) => {
        if (e.target.id === 'checkoutModal') closeCheckout();
    });
}

async function loadMenus() {
    try {
        const response = await fetch('/api/menu');
        allMenus = await response.json();

        // Render categories
        const categories = ['all', ...new Set(allMenus.map(m => m.kategori))];
        const filterContainer = document.getElementById('categoryFilters');
        filterContainer.innerHTML = '';

        categories.forEach(cat => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `filter-btn ${cat === 'all' ? 'active' : ''}`;
            btn.textContent = cat === 'all' ? '📋 Semua Menu' : `${cat}`;
            btn.addEventListener('click', () => {
                document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                selectedCategory = cat;
                renderMenus();
            });
            filterContainer.appendChild(btn);
        });

        renderMenus();
    } catch (error) {
        console.error('Error loading menus:', error);
        showMessage('Error memuat menu', 'error');
    }
}

async function loadPaymentMethods() {
    try {
        const response = await fetch('/api/payment-methods');
        const data = await response.json();
        
        const methods = data.data || data;
        if (!methods || !Array.isArray(methods)) {
            console.warn('No payment methods found:', methods);
            return;
        }
        
        console.log('Loaded payment methods:', methods);
        renderPaymentMethods(methods);
        
    } catch (error) {
        console.error('Error loading payment methods:', error);
        const methodsContainer = document.getElementById('paymentMethodsList');
        if (methodsContainer) {
            methodsContainer.innerHTML = '<div style="grid-column: 1/-1; text-align: center; color: #999; padding: 20px;">Error loading payment methods</div>';
        }
    }
}

function renderPaymentMethods(methods) {
    const methodsContainer = document.getElementById('paymentMethodsList');
    methodsContainer.innerHTML = '';
    
    if (!methods || methods.length === 0) {
        methodsContainer.innerHTML = '<div style="text-align: center; color: #999; padding: 20px;">Tidak ada metode pembayaran tersedia</div>';
        return;
    }
    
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
        padding: 12px 18px;
        background: #333;
        color: white;
        border: none;
        border-radius: 6px;
        cursor: pointer;
        font-weight: 600;
        font-size: 13px;
        transition: all 0.3s ease;
    `;
    selectTab.disabled = true;
    tabsContainer.appendChild(selectTab);
    
    // Separator
    const separator = document.createElement('div');
    separator.style.cssText = 'width: 1px; height: 30px; background: #ccc; margin: 0 5px;';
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
            padding: 10px 16px;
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
        
        tab.addEventListener('mouseover', () => {
            if (tab.dataset.category !== activeCategory) {
                tab.style.opacity = '0.8';
            }
        });
        
        tab.addEventListener('mouseout', () => {
            if (tab.dataset.category !== activeCategory) {
                tab.style.opacity = '1';
            }
        });
        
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
    
    methodsContainer.appendChild(tabsContainer);

    // Create category sections with 3-column grid layout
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
                    transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 8px;
                    position: relative;
                    overflow: hidden;
                    min-height: 180px;
                    justify-content: center;
                `;
                
                card.onmouseover = () => {
                    card.style.boxShadow = `0 6px 16px ${category.color}30`;
                    card.style.transform = 'translateY(-2px)';
                    card.style.borderColor = category.color;
                };
                
                card.onmouseout = () => {
                    card.style.boxShadow = '0 2px 6px rgba(0,0,0,0.08)';
                    card.style.transform = 'translateY(0)';
                    if (!card.querySelector('input[type="radio"]:checked')) {
                        card.style.borderColor = category.color;
                    }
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
                
                // Method name - lebih kecil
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
                
                // Radio button wrapper - lebih compact
                const radioContainer = document.createElement('div');
                radioContainer.style.cssText = `
                    width: 100%;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                `;
                
                const radioLabel = document.createElement('label');
                radioLabel.style.cssText = `
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    cursor: pointer;
                    font-size: 12px;
                    color: #666;
                `;
                
                const radioInput = document.createElement('input');
                radioInput.type = 'radio';
                radioInput.name = 'payment_method';
                radioInput.value = method.id_payment;
                radioInput.style.cursor = 'pointer';
                
                radioInput.addEventListener('change', () => {
                    document.querySelectorAll('[data-payment-category] div').forEach(c => {
                        c.style.borderColor = categories[c.parentElement.id.replace('payment-', '')].color;
                        c.style.boxShadow = '0 2px 6px rgba(0,0,0,0.08)';
                    });
                    card.style.borderColor = '#27ae60';
                    card.style.boxShadow = `0 6px 16px ${category.color}40`;
                    card.style.background = `linear-gradient(135deg, ${category.bg} 0%, ${category.color}15 100%)`;
                });
                
                radioLabel.appendChild(radioInput);
                radioContainer.appendChild(radioLabel);
                
                card.appendChild(logoContainer);
                card.appendChild(nameLabel);
                if (methodDisplay.nomor && methodDisplay.nomor !== '-') {
                    card.appendChild(nomorLabel);
                }
                if (methodDisplay.penerima && methodDisplay.penerima !== '-') {
                    card.appendChild(penerimaLabel);
                }
                card.appendChild(radioContainer);
                section.appendChild(card);
            });
        }
        
        methodsContainer.appendChild(section);
    });
}

function renderMenus() {
    const menuGrid = document.getElementById('menuGrid');
    menuGrid.innerHTML = '';

    let filtered = allMenus;
    if (selectedCategory !== 'all') {
        filtered = allMenus.filter(m => m.kategori === selectedCategory);
    }

    if (filtered.length === 0) {
        menuGrid.innerHTML = `
            <div class="empty-state">
                <i class="fas fa-inbox"></i>
                <p>Tidak ada menu di kategori ini</p>
            </div>
        `;
        return;
    }

    filtered.forEach(menu => {
        const card = document.createElement('div');
        card.className = `menu-card ${menu.is_available ? '' : 'unavailable'}`;

        card.innerHTML = `
            ${!menu.is_available ? '<div class="unavailable-badge">Tidak Tersedia</div>' : ''}
            <div class="menu-info">
                <div class="menu-name">${menu.name}</div>
                <div class="menu-category">${menu.kategori}</div>
                <div class="menu-desc">${menu.description || ''}</div>
                <div class="menu-footer">
                    <div class="menu-price">${formatCurrency(menu.price)}</div>
                    <input type="number" class="quantity-input" value="1" min="1" max="99" data-menu-id="${menu.id}" ${menu.is_available ? '' : 'disabled'}>
                    <button class="add-btn" data-menu-id="${menu.id}" onclick="addToCart(${menu.id})" ${menu.is_available ? '' : 'disabled'}>
                        <i class="fas fa-plus"></i> Keranjang
                    </button>
                </div>
            </div>
        `;
        menuGrid.appendChild(card);
    });
}

function addToCart(menuId) {
    const menu = allMenus.find(m => m.id === menuId);
    if (!menu || !menu.is_available) return;

    const quantityInput = document.querySelector(`input[data-menu-id="${menuId}"]`);
    const quantity = parseInt(quantityInput.value) || 1;

    // Check if menu already in cart
    const existingItem = cart.find(item => item.id === menuId);
    if (existingItem) {
        existingItem.quantity += quantity;
    } else {
        cart.push({
            id: menuId,
            name: menu.name,
            price: menu.price,
            quantity: quantity
        });
    }

    saveCartToStorage();
    updateCartUI();
    showMessage(`${menu.name} ditambahkan ke keranjang`, 'success');
    quantityInput.value = 1;
}

function updateCartUI() {
    document.getElementById('cartCount').textContent = cart.reduce((sum, item) => sum + item.quantity, 0);
    
    const cartItemsContainer = document.getElementById('cartItems');
    const cartTotal = calculateTotal();

    if (cart.length === 0) {
        cartItemsContainer.innerHTML = '<div class="cart-empty">Keranjang Anda Kosong</div>';
        document.getElementById('cartTotal').textContent = formatCurrency(0);
        document.getElementById('checkoutBtn').disabled = true;
        return;
    }

    cartItemsContainer.innerHTML = '';
    cart.forEach((item, index) => {
        const itemDiv = document.createElement('div');
        itemDiv.className = 'cart-item';
        itemDiv.innerHTML = `
            <div class="cart-item-info">
                <div class="cart-item-name">${item.name}</div>
                <div class="cart-item-qty">${item.quantity} x ${formatCurrency(item.price)}</div>
                <div class="cart-item-price">${formatCurrency(item.price * item.quantity)}</div>
            </div>
            <button class="cart-item-remove" onclick="removeFromCart(${index})">
                <i class="fas fa-trash"></i>
            </button>
        `;
        cartItemsContainer.appendChild(itemDiv);
    });

    document.getElementById('cartTotal').textContent = formatCurrency(cartTotal);
    document.getElementById('checkoutBtn').disabled = false;
}

function removeFromCart(index) {
    cart.splice(index, 1);
    saveCartToStorage();
    updateCartUI();
    showMessage('Item dihapus dari keranjang', 'success');
}

function openCheckout() {
    if (cart.length === 0) {
        showMessage('Keranjang kosong', 'error');
        return;
    }

    const total = calculateTotal();

    // Render checkout items
    const itemsList = document.getElementById('checkoutItemsList');
    itemsList.innerHTML = '';
    cart.forEach(item => {
        const row = document.createElement('div');
        row.className = 'checkout-item-row';
        row.innerHTML = `
            <span>${item.name} x${item.quantity}</span>
            <span>${formatCurrency(item.price * item.quantity)}</span>
        `;
        itemsList.appendChild(row);
    });

    document.getElementById('checkoutTotal').textContent = formatCurrency(total);
    
    // Load and display payment methods
    loadPaymentMethods();
    
    document.getElementById('checkoutModal').classList.add('active');
    closeCart();
}

function closeCheckout() {
    document.getElementById('checkoutModal').classList.remove('active');
}

async function submitCheckout(e) {
    e.preventDefault();

    // Get selected payment method from radio button
    const selectedPaymentRadio = document.querySelector('input[name="paymentMethod"]:checked');
    const paymentMethod = selectedPaymentRadio ? selectedPaymentRadio.value : null;
    const notes = document.getElementById('notes').value;

    if (!paymentMethod) {
        showCheckoutMessage('Pilih metode pembayaran', 'error');
        return;
    }

    if (cart.length === 0) {
        showCheckoutMessage('Keranjang kosong', 'error');
        return;
    }

    try {
        // Prepare order data
        const items = cart.map(item => ({
            menu_id: item.id,
            quantity: item.quantity,
            price: item.price,
            subtotal: item.price * item.quantity
        }));

        const total = calculateTotal();

        const orderData = {
            items: items,
            total_amount: total,
            payment_method: paymentMethod,
            notes: notes,
            table_number: document.getElementById('tableNumber') ? document.getElementById('tableNumber').value : null,
            status: 'pending'
        };

        const response = await fetch('/api/orders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(orderData)
        });

        const data = await response.json();

        if (data.success) {
            showCheckoutMessage(`Pesanan berhasil dibuat! No. Pesanan: #${data.orderId}`, 'success');
            
            // Clear cart
            cart = [];
            saveCartToStorage();
            updateCartUI();

            // Reset form
            document.getElementById('checkoutForm').reset();

            setTimeout(() => {
                closeCheckout();
                showMessage('Pesanan Anda telah diterima. Silakan tunggu untuk diproses', 'success');
            }, 2000);
        } else {
            showCheckoutMessage(data.message || 'Gagal membuat pesanan', 'error');
        }
    } catch (error) {
        console.error('Error submitting checkout:', error);
        showCheckoutMessage('Error membuat pesanan', 'error');
    }
}
function toggleCart() {
    document.getElementById('cartSidebar').classList.toggle('active');
}

function closeCart() {
    document.getElementById('cartSidebar').classList.remove('active');
}

// logout() is defined in utils.js - imported globally

// Storage functions
function saveCartToStorage() {
    localStorage.setItem('kafe_cart', JSON.stringify(cart));
}

function loadCartFromStorage() {
    const stored = localStorage.getItem('kafe_cart');
    if (stored) {
        cart = JSON.parse(stored);
        updateCartUI();
    }
}

// Helper: Calculate cart total
function calculateTotal() {
    return cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
}

// Helper: Show message in checkout modal
function showCheckoutMessage(message, type) {
    const messageDiv = document.getElementById('checkoutMessage');
    messageDiv.className = `message ${type}`;
    messageDiv.textContent = message;
}
