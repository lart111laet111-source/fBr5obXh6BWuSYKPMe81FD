// ===== مشاوير - تطبيق حجز المشاوير =====

// ===== الإعدادات =====
const STORAGE_KEY = 'mashaweer_orders';
const SETTINGS_KEY = 'mashaweer_settings';
const ADMIN_KEY = 'mashaweer_admin_logged';

function getSettings() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {
      waNumber: '962776930761',
      adminPassword: 'admin123',
    };
  } catch { return { waNumber: '962776930761', adminPassword: 'admin123' }; }
}

function saveSettingsData(data) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(data));
}

// ===== إدارة الطلبات =====
function getOrders() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; }
  catch { return []; }
}

function saveOrders(orders) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(orders));
}

// ===== متغيرات الحالة =====
let currentService = '';
let currentPage = 'home';
let currentOrderType = 'بقالة';

// خريطة الاستلام والتوصيل
const maps = { from: null, to: null };
const markers = { from: null, to: null };
const coords = { from: null, to: null };

// ===== اختيار نوع الطلب =====
window.selectOrderType = function(el, type) {
  document.querySelectorAll('.order-type-card').forEach(c => c.classList.remove('selected'));
  el.classList.add('selected');
  currentOrderType = type;
};

// ===== خريطة الموقع =====
window.openMap = function(which) {
  const previewEl = document.getElementById(which + 'MapPreview');
  const isHidden = previewEl.classList.contains('hidden');

  // إغلاق الخريطة الأخرى
  ['from','to'].forEach(w => {
    if (w !== which) document.getElementById(w + 'MapPreview').classList.add('hidden');
  });

  if (!isHidden) {
    previewEl.classList.add('hidden');
    return;
  }

  previewEl.classList.remove('hidden');

  // تهيئة الخريطة مرة واحدة
  if (!maps[which]) {
    // الموقع الافتراضي: عمّان، الأردن
    const defaultLat = 31.9539;
    const defaultLng = 35.9106;

    maps[which] = L.map(which + 'MapContainer', {
      center: [defaultLat, defaultLng],
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(maps[which]);

    // أيقونة دبوس مخصصة
    const pinIcon = L.divIcon({
      html: `<div style="font-size:36px;line-height:1;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.4));">📍</div>`,
      className: '',
      iconSize: [36, 36],
      iconAnchor: [18, 36],
    });

    // وضع دبوس قابل للسحب
    markers[which] = L.marker([defaultLat, defaultLng], {
      draggable: true,
      icon: pinIcon,
    }).addTo(maps[which]);

    // تحديث الإحداثيات عند السحب
    markers[which].on('dragend', () => updateCoords(which));

    // نقر على الخريطة لتحريك الدبوس
    maps[which].on('click', (e) => {
      markers[which].setLatLng(e.latlng);
      updateCoords(which);
    });

    // محاولة تحديد الموقع الحالي
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(pos => {
        const latlng = [pos.coords.latitude, pos.coords.longitude];
        maps[which].setView(latlng, 15);
        markers[which].setLatLng(latlng);
        updateCoords(which);
      }, () => {
        updateCoords(which);
      });
    } else {
      updateCoords(which);
    }
  }

  // إعادة حساب حجم الخريطة بعد الظهور
  setTimeout(() => maps[which].invalidateSize(), 100);
};

function updateCoords(which) {
  const latlng = markers[which].getLatLng();
  coords[which] = latlng;
  const label = which === 'from' ? 'نقطة الاستلام' : 'نقطة التوصيل';
  document.getElementById(which + 'Coords').textContent =
    `${label}: ${latlng.lat.toFixed(5)}, ${latlng.lng.toFixed(5)}`;
}

window.confirmLocation = function(which) {
  if (!coords[which]) return;
  const latlng = coords[which];
  const inputId = which === 'from' ? 'fromLocation' : 'toLocation';
  const label = which === 'from' ? 'موقع الاستلام' : 'موقع التوصيل';

  // حفظ الإحداثيات في الحقل
  const mapsLink = `https://www.google.com/maps?q=${latlng.lat},${latlng.lng}`;
  document.getElementById(inputId).value = `${label} (${latlng.lat.toFixed(4)}, ${latlng.lng.toFixed(4)})`;
  document.getElementById(inputId).dataset.mapsLink = mapsLink;
  document.getElementById(inputId).dataset.lat = latlng.lat;
  document.getElementById(inputId).dataset.lng = latlng.lng;

  document.getElementById(which + 'MapPreview').classList.add('hidden');
  showToast(`✅ تم تحديد ${label}`, 'success');
};

// ===== الصفحات =====
window.navigateTo = function(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.querySelectorAll('.sidebar-link').forEach(l => l.classList.remove('active'));

  const targetPage = document.getElementById('page-' + page);
  if (targetPage) targetPage.classList.add('active');

  const navBtn = document.querySelector(`.nav-item[data-page="${page}"]`);
  if (navBtn) navBtn.classList.add('active');

  const sideLink = document.querySelector(`.sidebar-link[data-page="${page}"]`);
  if (sideLink) sideLink.classList.add('active');

  currentPage = page;
  closeSidebar();

  if (page === 'orders') renderOrders();
  if (page === 'admin') loadAdminPage();

  window.scrollTo({ top: 0, behavior: 'smooth' });
};

// ===== اختيار الخدمة =====
window.selectService = function(service) {
  currentService = service;
  document.querySelectorAll('.service-card').forEach(card => {
    card.classList.remove('selected');
    if (card.querySelector('.service-name').textContent === service) {
      card.classList.add('selected');
    }
  });
  document.getElementById('selectedServiceLabel').textContent = `حجز: ${service}`;
  document.getElementById('bookingForm').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
};

// ===== تقديم الطلب =====
window.submitOrder = function() {
  const name = document.getElementById('clientName').value.trim();
  const phone = document.getElementById('clientPhone').value.trim();
  const from = document.getElementById('fromLocation').value.trim();
  const to = document.getElementById('toLocation').value.trim();
  const notes = document.getElementById('orderNotes').value.trim();

  if (!name) { showToast('يرجى إدخال اسمك', 'error'); return; }
  if (!phone) { showToast('يرجى إدخال رقم الهاتف', 'error'); return; }
  if (!from) { showToast('يرجى إدخال نقطة الانطلاق', 'error'); return; }
  if (!to) { showToast('يرجى إدخال الوجهة', 'error'); return; }

  const service = 'توصيل طلبات';
  const orderType = currentOrderType || 'بقالة';

  // روابط الخريطة إن وجدت
  const fromInput = document.getElementById('fromLocation');
  const toInput = document.getElementById('toLocation');
  const fromMapsLink = fromInput.dataset.mapsLink || '';
  const toMapsLink = toInput.dataset.mapsLink || '';

  const order = {
    id: Date.now().toString(),
    service,
    orderType,
    name,
    phone,
    from,
    to,
    fromMapsLink,
    toMapsLink,
    notes,
    status: 'pending',
    time: new Date().toLocaleString('ar-EG'),
  };

  const orders = getOrders();
  orders.unshift(order);
  saveOrders(orders);

  // رابط الواتساب
  const settings = getSettings();
  const waMsg = encodeURIComponent(
    `📦 طلب توصيل جديد\n` +
    `━━━━━━━━━━━━━━\n` +
    `👤 الاسم: ${name}\n` +
    `📞 الهاتف: ${phone}\n` +
    `🔖 نوع الطلب: ${orderType}\n` +
    `📍 عنوان الاستلام: ${from}\n` +
    (fromMapsLink ? `🗺️ خريطة الاستلام: ${fromMapsLink}\n` : '') +
    `📍 عنوان التوصيل: ${to}\n` +
    (toMapsLink ? `🗺️ خريطة التوصيل: ${toMapsLink}\n` : '') +
    (notes ? `📝 وصف الطلب: ${notes}\n` : '') +
    `━━━━━━━━━━━━━━\n` +
    `شكراً لاختياركم مشاوير!`
  );
  const waLink = `https://wa.me/${settings.waNumber}?text=${waMsg}`;

  // تفريغ النموذج
  document.getElementById('clientName').value = '';
  document.getElementById('clientPhone').value = '';
  const fromEl = document.getElementById('fromLocation');
  const toEl = document.getElementById('toLocation');
  fromEl.value = ''; fromEl.dataset.mapsLink = ''; fromEl.dataset.lat = ''; fromEl.dataset.lng = '';
  toEl.value = ''; toEl.dataset.mapsLink = ''; toEl.dataset.lat = ''; toEl.dataset.lng = '';
  document.getElementById('orderNotes').value = '';
  coords.from = null; coords.to = null;
  document.getElementById('fromCoords').textContent = '';
  document.getElementById('toCoords').textContent = '';
  document.getElementById('fromMapPreview').classList.add('hidden');
  document.getElementById('toMapPreview').classList.add('hidden');

  // إظهار نافذة النجاح
  document.getElementById('successMsg').textContent = `تم تسجيل طلب التوصيل بنجاح! سيتواصل معك فريقنا قريباً.`;
  document.getElementById('waConfirmLink').href = waLink;
  document.getElementById('successModal').classList.remove('hidden');
};

// ===== إغلاق النافذة =====
window.closeModal = function() {
  document.getElementById('successModal').classList.add('hidden');
};

// ===== عرض طلباتي =====
function renderOrders() {
  const orders = getOrders();
  const list = document.getElementById('ordersList');
  if (!orders.length) {
    list.innerHTML = `<div class="empty-state"><div class="empty-icon">📦</div><p>لا توجد طلبات حتى الآن</p><small>اطلب أول توصيلة الآن!</small></div>`;
    return;
  }
  list.innerHTML = orders.map(o => `
    <div class="order-card">
      <div class="order-card-header">
        <span class="order-service">${o.orderType || o.service}</span>
        <span class="order-status ${o.status === 'done' ? 'done' : 'pending'}">${o.status === 'done' ? '✅ مكتمل' : '⏳ معلق'}</span>
      </div>
      <div class="order-details">
        👤 ${o.name} &nbsp;|&nbsp; 📞 ${o.phone}<br>
        📍 من: ${o.from} ${o.fromMapsLink ? `<a href="${o.fromMapsLink}" target="_blank" style="color:var(--primary);font-size:12px;">🗺️ خريطة</a>` : ''}<br>
        📍 إلى: ${o.to} ${o.toMapsLink ? `<a href="${o.toMapsLink}" target="_blank" style="color:var(--primary);font-size:12px;">🗺️ خريطة</a>` : ''}
        ${o.notes ? `<br>📝 ${o.notes}` : ''}
      </div>
      <div class="order-time">🕐 ${o.time}</div>
    </div>
  `).join('');
}

// ===== الأدمن =====
window.adminLogin = function() {
  const pwd = document.getElementById('adminPasswordInput').value;
  const settings = getSettings();
  if (pwd === settings.adminPassword) {
    localStorage.setItem(ADMIN_KEY, '1');
    document.getElementById('adminLogin').classList.add('hidden');
    document.getElementById('adminPanel').classList.remove('hidden');
    loadAdminPanel();
    showToast('مرحباً، تم الدخول بنجاح', 'success');
  } else {
    showToast('كلمة مرور خاطئة', 'error');
  }
};

window.adminLogout = function() {
  localStorage.removeItem(ADMIN_KEY);
  document.getElementById('adminPanel').classList.add('hidden');
  document.getElementById('adminLogin').classList.remove('hidden');
  document.getElementById('adminPasswordInput').value = '';
};

function loadAdminPage() {
  const isLogged = localStorage.getItem(ADMIN_KEY) === '1';
  if (isLogged) {
    document.getElementById('adminLogin').classList.add('hidden');
    document.getElementById('adminPanel').classList.remove('hidden');
    loadAdminPanel();
  } else {
    document.getElementById('adminLogin').classList.remove('hidden');
    document.getElementById('adminPanel').classList.add('hidden');
  }
}

function loadAdminPanel() {
  const orders = getOrders();
  const pending = orders.filter(o => o.status === 'pending').length;
  const done = orders.filter(o => o.status === 'done').length;
  document.getElementById('totalOrders').textContent = orders.length;
  document.getElementById('pendingOrders').textContent = pending;
  document.getElementById('doneOrders').textContent = done;

  // تحميل الإعدادات
  const settings = getSettings();
  document.getElementById('waNumberInput').value = settings.waNumber;

  // عرض الطلبات
  const adminList = document.getElementById('adminOrdersList');
  if (!orders.length) {
    adminList.innerHTML = `<div class="empty-state"><div class="empty-icon">📭</div><p>لا توجد طلبات</p></div>`;
    return;
  }
  adminList.innerHTML = orders.map(o => `
    <div class="admin-order-card" id="aoc-${o.id}">
      <div class="admin-order-header">
        <span class="admin-order-name">👤 ${o.name} — ${o.orderType || o.service}</span>
        <div class="admin-order-actions">
          ${o.status === 'pending' ? `<button class="status-btn complete" onclick="markDone('${o.id}')">✅ إتمام</button>` : `<span class="order-status done">مكتمل</span>`}
          <button class="status-btn delete" onclick="deleteOrder('${o.id}')">🗑️</button>
        </div>
      </div>
      <div class="order-details">
        📞 ${o.phone}<br>
        📍 من: ${o.from} ${o.fromMapsLink ? `<a href="${o.fromMapsLink}" target="_blank" style="color:var(--primary);">🗺️</a>` : ''}<br>
        📍 إلى: ${o.to} ${o.toMapsLink ? `<a href="${o.toMapsLink}" target="_blank" style="color:var(--primary);">🗺️</a>` : ''}
        ${o.notes ? `<br>📝 ${o.notes}` : ''}
      </div>
      <div class="order-time">🕐 ${o.time}</div>
    </div>
  `).join('');
}

window.markDone = function(id) {
  const orders = getOrders();
  const idx = orders.findIndex(o => o.id === id);
  if (idx !== -1) {
    orders[idx].status = 'done';
    saveOrders(orders);
    loadAdminPanel();
    showToast('تم تحديد الطلب كمكتمل', 'success');
  }
};

window.deleteOrder = function(id) {
  if (!confirm('هل أنت متأكد من حذف هذا الطلب؟')) return;
  const orders = getOrders().filter(o => o.id !== id);
  saveOrders(orders);
  loadAdminPanel();
  showToast('تم حذف الطلب', 'success');
};

window.saveSettings = function() {
  const waNum = document.getElementById('waNumberInput').value.trim();
  const newPwd = document.getElementById('newAdminPwd').value.trim();
  const settings = getSettings();

  if (waNum) settings.waNumber = waNum.replace(/[^0-9]/g, '');
  if (newPwd) settings.adminPassword = newPwd;

  saveSettingsData(settings);

  // تحديث روابط الواتساب في الصفحة
  updateWaLinks(settings.waNumber);

  document.getElementById('newAdminPwd').value = '';
  showToast('تم حفظ الإعدادات بنجاح', 'success');
};

function updateWaLinks(num) {
  document.querySelectorAll('a[href*="wa.me"]').forEach(a => {
    const href = a.getAttribute('href');
    if (!href.includes('?text=')) {
      a.href = `https://wa.me/${num}`;
    }
  });
}

// ===== القائمة الجانبية =====
function openSidebar() {
  document.getElementById('sidebar').classList.add('open');
  document.getElementById('sidebarOverlay').classList.add('active');
  document.body.style.overflow = 'hidden';
}

function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebarOverlay').classList.remove('active');
  document.body.style.overflow = '';
}

// ===== التوست =====
let toastTimer = null;
function showToast(msg, type = '') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast' + (type ? ' ' + type : '');
  t.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 3000);
}

// ===== تهيئة الأحداث =====
document.addEventListener('DOMContentLoaded', () => {
  // شاشة الترحيب
  setTimeout(() => {
    const splash = document.getElementById('splash-screen');
    const app = document.getElementById('app');
    splash.classList.add('fade-out');
    setTimeout(() => {
      splash.remove();
      app.classList.remove('hidden');
    }, 500);
  }, 1900);

  // القائمة
  document.getElementById('menuBtn').addEventListener('click', openSidebar);
  document.getElementById('sidebarClose').addEventListener('click', closeSidebar);
  document.getElementById('sidebarOverlay').addEventListener('click', closeSidebar);

  // واتساب علوي
  document.getElementById('whatsappTopBtn').addEventListener('click', () => {
    const settings = getSettings();
    window.open(`https://wa.me/${settings.waNumber}`, '_blank');
  });

  // التنقل بالشريط السفلي
  document.querySelectorAll('.nav-item[data-page]').forEach(btn => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.page));
  });

  // التنقل بالقائمة الجانبية
  document.querySelectorAll('.sidebar-link[data-page]').forEach(link => {
    link.addEventListener('click', e => {
      e.preventDefault();
      navigateTo(link.dataset.page);
    });
  });

  // لوحة التحكم من القائمة
  document.getElementById('adminEntryLink').addEventListener('click', () => {
    navigateTo('admin');
  });

  // إغلاق النافذة بالضغط خارجها
  document.getElementById('successModal').addEventListener('click', e => {
    if (e.target === document.getElementById('successModal')) closeModal();
  });

  // PWA Install
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredPrompt = e;
    // يمكن إضافة زر تثبيت لاحقاً
  });
});
