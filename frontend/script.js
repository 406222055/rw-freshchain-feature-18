const state = {
  suppliers: [],
  products: [],
  leaders: [],
  allCommunities: [],
  orders: [],
  summary: {},
  pickingList: [],
  orderCommunityFilter: '',
  pickingCommunityFilter: '',
  pendingOrderPayload: null
};

const statusTone = {
  '待分拣': 'amber',
  '已分拣': 'blue',
  '配送中': 'blue',
  '已签收': 'green',
  '已取消': 'red'
};

const money = value => `¥${Number(value || 0).toFixed(2)}`;

function $(selector, root = document) {
  return root.querySelector(selector);
}

function $all(selector, root = document) {
  return Array.from(root.querySelectorAll(selector));
}

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  window.clearTimeout(toast.timer);
  toast.timer = window.setTimeout(() => el.classList.remove('show'), 2200);
}

async function request(path, options = {}) {
  const response = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const payload = await response.json();
  if (!response.ok) {
    const err = new Error(payload.error || '请求失败');
    err.payload = payload;
    err.status = response.status;
    throw err;
  }
  return payload;
}

function formPayload(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function getUniqueCommunities() {
  const map = new Map();
  state.allCommunities.forEach(c => {
    const key = c.communityName;
    if (!map.has(key)) {
      map.set(key, c.communityName);
    }
  });
  return Array.from(map.values());
}

function getCommunityFilterOptions(selectedValue = '') {
  const names = getUniqueCommunities();
  const allOpt = `<option value=""${selectedValue === '' ? ' selected' : ''}>全部社区</option>`;
  const opts = names
    .map(name => {
      const key = name;
      return `<option value="${encodeURIComponent(key)}"${selectedValue === key ? ' selected' : ''}>${name}</option>`;
    })
    .join('');
  return allOpt + opts;
}

async function loadData() {
  const payload = await request('/api/bootstrap');
  Object.assign(state, payload);
  state.orderCommunityFilter = '';
  state.pickingCommunityFilter = '';
  render();
}

function supplierName(id) {
  return state.suppliers.find(item => item.id === Number(id))?.name || '未关联供应商';
}

function productOptions() {
  return state.products
    .filter(product => product.status === 'active' && product.stock > 0)
    .map(product => `<option value="${product.id}">${product.name}｜库存 ${product.stock}</option>`)
    .join('');
}

function renderSelects() {
  const supplierOptions = state.suppliers
    .map(item => `<option value="${item.id}">${item.name}</option>`)
    .join('');
  $('[name="supplierId"]', $('#productForm')).innerHTML = supplierOptions;

  const orderCommunitySelect = $('#orderCommunitySelect');
  const prevOrderCommunity = orderCommunitySelect ? orderCommunitySelect.value : '';
  const communityNames = getUniqueCommunities();
  const orderCommunityOpts =
    '<option value="">请选择社区</option>' +
    communityNames
      .map(name => `<option value="${encodeURIComponent(name)}">${name}</option>`)
      .join('');
  orderCommunitySelect.innerHTML = orderCommunityOpts;
  if (prevOrderCommunity && communityNames.includes(decodeURIComponent(prevOrderCommunity))) {
    orderCommunitySelect.value = prevOrderCommunity;
  }

  const orderLeaderSelect = $('#orderLeaderSelect');
  const prevOrderLeader = orderLeaderSelect ? orderLeaderSelect.value : '';
  const selectedCommunity = decodeURIComponent(orderCommunitySelect.value || '');
  if (!selectedCommunity) {
    orderLeaderSelect.disabled = true;
    orderLeaderSelect.innerHTML = '<option value="">请先选择社区</option>';
  } else {
    const candidates = state.allCommunities.filter(c => c.communityName === selectedCommunity);
    orderLeaderSelect.disabled = candidates.length === 0;
    orderLeaderSelect.innerHTML =
      (candidates.length > 1 ? '<option value="">请选择团长</option>' : '') +
      candidates
        .map(c => `<option value="${c.leaderId}" data-community-id="${c.communityId}">${c.leaderName}｜${c.address}</option>`)
        .join('');
    if (prevOrderLeader && candidates.some(c => String(c.leaderId) === String(prevOrderLeader))) {
      orderLeaderSelect.value = prevOrderLeader;
    } else if (candidates.length === 1 && candidates[0]) {
      orderLeaderSelect.value = String(candidates[0].leaderId);
    }
  }

  $all('.order-product').forEach(select => {
    const currentValue = select.value;
    select.innerHTML = productOptions();
    if (currentValue) {
      select.value = currentValue;
    }
  });

  $('#orderCommunityFilter').innerHTML = getCommunityFilterOptions(state.orderCommunityFilter);
  $('#pickingCommunityFilter').innerHTML = getCommunityFilterOptions(state.pickingCommunityFilter);
}

function renderMetrics() {
  const rows = [
    ['订单数', state.summary.orderCount || 0],
    ['销售额', money(state.summary.totalSales)],
    ['待分拣', state.summary.pendingPickCount || 0],
    ['在售商品', state.summary.activeProductCount || 0],
    ['库存预警', state.summary.lowStockCount || 0]
  ];
  $('#metrics').innerHTML = rows
    .map(([label, value]) => `<div class="metric"><span>${label}</span><strong>${value}</strong></div>`)
    .join('');
}

async function refreshPickingList() {
  const params = new URLSearchParams();
  if (state.pickingCommunityFilter) {
    params.set('communityName', state.pickingCommunityFilter);
  }
  const url = '/api/picking' + (params.toString() ? `?${params.toString()}` : '');
  try {
    state.pickingList = await request(url);
  } catch (_) {
    state.pickingList = [];
  }
}

function renderPicking() {
  const showCommunity = !!state.pickingCommunityFilter;
  $('#pickingCommunityHeader').style.display = showCommunity ? '' : 'none';
  const rows = state.pickingList;
  $('#pickingRows').innerHTML = rows.length
    ? rows
        .map(
          item => `
            <tr>
              <td>${item.productName}</td>
              <td>${item.supplierName}</td>
              <td>${item.quantity} ${item.unit}</td>
              <td>${item.orderCount}</td>
              ${showCommunity ? `<td>${item.communityName || ''}</td>` : ''}
            </tr>
          `
        )
        .join('')
    : `<tr><td colspan="${showCommunity ? 5 : 4}">暂无待分拣商品</td></tr>`;
}

function renderStockAlerts() {
  const rows = state.products.filter(product => product.stock <= product.minStock);
  $('#stockAlerts').innerHTML = rows.length
    ? rows
        .map(
          product => `
            <article class="list-item">
              <h3>${product.name}</h3>
              <p>${supplierName(product.supplierId)}｜当前库存 ${product.stock} ${product.unit}｜安全库存 ${product.minStock}</p>
            </article>
          `
        )
        .join('')
    : '<div class="empty">暂无库存预警</div>';
}

function renderProducts() {
  $('#productCards').innerHTML = state.products
    .map(
      product => `
        <article class="card">
          <h3>${product.name}</h3>
          <p>${supplierName(product.supplierId)}｜${product.category}</p>
          <div class="meta">
            <span class="pill green">团购价 ${money(product.salePrice)}</span>
            <span class="pill">采购价 ${money(product.purchasePrice)}</span>
            <span class="pill ${product.stock <= product.minStock ? 'red' : 'blue'}">库存 ${product.stock} ${product.unit}</span>
          </div>
        </article>
      `
    )
    .join('');
}

function getFilteredOrders() {
  if (!state.orderCommunityFilter) return state.orders;
  return state.orders.filter(order => order.communityName === state.orderCommunityFilter);
}

function renderOrders() {
  const orders = getFilteredOrders();
  $('#orderList').innerHTML = orders.length
    ? orders
        .map(
          order => `
            <article class="order-card">
              <div class="order-top">
                <div>
                  <h3>${order.orderNo}</h3>
                  <p>${order.customerName}｜${order.customerPhone}</p>
                  <p>${order.leaderName} · ${order.communityName}｜${order.pickupTime}</p>
                </div>
                <div class="order-total">${money(order.totalAmount)}</div>
              </div>
              <div class="order-lines">
                ${order.items
                  .map(item => `<span>${item.productName} × ${item.quantity} ${item.unit}，小计 ${money(item.subtotal)}</span>`)
                  .join('')}
              </div>
              <div class="meta">
                <span class="pill ${statusTone[order.status] || ''}">${order.status}</span>
                <span class="pill">${order.communityName}</span>
                <span class="pill">${order.address}</span>
              </div>
              <button data-advance="${order.id}" ${order.status === '已签收' ? 'disabled' : ''}>推进状态</button>
            </article>
          `
        )
        .join('')
    : '<div class="empty">暂无订单</div>';
}

function renderPartners() {
  $('#supplierList').innerHTML = state.suppliers
    .map(
      supplier => `
        <article class="list-item">
          <h3>${supplier.name}</h3>
          <p>${supplier.contactName}｜${supplier.phone}｜${supplier.category}｜${supplier.settlementCycle}</p>
        </article>
      `
    )
    .join('');

  $('#leaderList').innerHTML = state.leaders
    .map(
      leader => {
        const communities = (leader.communities || [])
          .map(c => `${c.name}（${c.address}）`)
          .join('、');
        return `
          <article class="list-item">
            <h3>${leader.name}</h3>
            <p>${leader.phone}｜服务社区：${communities || '无'}</p>
          </article>
        `;
      }
    )
    .join('');
}

function addCommunityRow() {
  const wrapper = document.createElement('div');
  wrapper.className = 'community-row';
  wrapper.innerHTML = `
    <label>社区名称<input class="community-name" required placeholder="例：锦绣花园" /></label>
    <label>自提地址<input class="community-address" required placeholder="例：北门自提点" /></label>
    <button type="button" class="icon-btn" title="删除">×</button>
  `;
  $('.icon-btn', wrapper).addEventListener('click', () => {
    wrapper.remove();
    if (!$all('.community-row').length) {
      addCommunityRow();
    }
  });
  $('#leaderCommunities').appendChild(wrapper);
}

function collectLeaderCommunities() {
  return $all('.community-row').map(row => ({
    name: $('.community-name', row).value.trim(),
    address: $('.community-address', row).value.trim()
  }));
}

function addOrderItem() {
  const wrapper = document.createElement('div');
  wrapper.className = 'order-line';
  wrapper.innerHTML = `
    <label>商品<select class="order-product" required>${productOptions()}</select></label>
    <label>数量<input class="order-quantity" type="number" min="1" step="1" value="1" required /></label>
    <button type="button" class="icon-btn" title="删除">×</button>
  `;
  $('.icon-btn', wrapper).addEventListener('click', () => {
    wrapper.remove();
    if (!$all('.order-line').length) {
      addOrderItem();
    }
  });
  $('#orderItems').appendChild(wrapper);
}

function collectOrderItems() {
  return $all('.order-line').map(row => ({
    productId: Number($('.order-product', row).value),
    quantity: Number($('.order-quantity', row).value)
  }));
}

function openLeaderConfirmModal(payload, candidates, communityName) {
  state.pendingOrderPayload = payload;
  $('#leaderConfirmDesc').textContent = `「${communityName}」有 ${candidates.length} 位团长服务，请选择您要下单的团长：`;
  $('#leaderCandidates').innerHTML = candidates
    .map(
      c => `
        <button type="button" class="candidate-btn" data-leader-id="${c.leaderId}" data-community-id="${c.communityId}">
          <strong>${c.leaderName}</strong>
          <span>${c.address}</span>
          <span>${c.leaderPhone}</span>
        </button>
      `
    )
    .join('');
  $('#leaderConfirmModal').classList.add('is-open');
  $('#leaderConfirmModal').setAttribute('aria-hidden', 'false');
}

function closeLeaderConfirmModal() {
  state.pendingOrderPayload = null;
  $('#leaderConfirmModal').classList.remove('is-open');
  $('#leaderConfirmModal').setAttribute('aria-hidden', 'true');
}

async function submitOrderWithConfirm(payload) {
  try {
    await request('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    $('#orderForm').reset();
    $('#orderItems').innerHTML = '';
    addOrderItem();
    await loadData();
    toast('订单已提交');
  } catch (error) {
    if (error.status === 409 && error.payload && error.payload.type === 'MULTI_LEADER_CONFIRM') {
      openLeaderConfirmModal(payload, error.payload.candidates, error.payload.communityName);
      return;
    }
    toast(error.message);
  }
}

function render() {
  renderSelects();
  renderMetrics();
  renderPicking();
  renderStockAlerts();
  renderProducts();
  renderOrders();
  renderPartners();
}

function bindTabs() {
  $all('.tab').forEach(button => {
    button.addEventListener('click', () => {
      $all('.tab').forEach(item => item.classList.remove('is-active'));
      $all('.view').forEach(item => item.classList.remove('is-active'));
      button.classList.add('is-active');
      $(`#${button.dataset.view}`).classList.add('is-active');
    });
  });
}

function bindCommunityForms() {
  $('#addCommunity').addEventListener('click', addCommunityRow);
  if (!$all('.community-row').length) {
    addCommunityRow();
  }
}

function bindOrderCommunityChange() {
  $('#orderCommunitySelect').addEventListener('change', () => {
    renderSelects();
  });
}

function bindFilters() {
  $('#orderCommunityFilter').addEventListener('change', async e => {
    const raw = e.target.value;
    state.orderCommunityFilter = raw ? decodeURIComponent(raw) : '';
    renderOrders();
  });

  $('#pickingCommunityFilter').addEventListener('change', async e => {
    const raw = e.target.value;
    state.pickingCommunityFilter = raw ? decodeURIComponent(raw) : '';
    await refreshPickingList();
    renderPicking();
  });
}

function bindModal() {
  $all('[data-close-modal]').forEach(el => {
    el.addEventListener('click', closeLeaderConfirmModal);
  });

  $('#leaderCandidates').addEventListener('click', async e => {
    const btn = e.target.closest('.candidate-btn');
    if (!btn || !state.pendingOrderPayload) return;
    const leaderId = Number(btn.dataset.leaderId);
    const communityId = Number(btn.dataset.communityId);
    const payload = {
      ...state.pendingOrderPayload,
      leaderId,
      communityId,
      confirmLeader: true
    };
    closeLeaderConfirmModal();
    try {
      await request('/api/orders', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      $('#orderForm').reset();
      $('#orderItems').innerHTML = '';
      addOrderItem();
      await loadData();
      toast('订单已提交');
    } catch (error) {
      toast(error.message);
    }
  });
}

function bindForms() {
  $('#supplierForm').addEventListener('submit', async event => {
    event.preventDefault();
    try {
      await request('/api/suppliers', {
        method: 'POST',
        body: JSON.stringify(formPayload(event.currentTarget))
      });
      event.currentTarget.reset();
      await loadData();
      toast('供应商已保存');
    } catch (error) {
      toast(error.message);
    }
  });

  $('#leaderForm').addEventListener('submit', async event => {
    event.preventDefault();
    try {
      const base = formPayload(event.currentTarget);
      const communities = collectLeaderCommunities();
      const payload = {
        name: base.name,
        phone: base.phone,
        communities
      };
      await request('/api/leaders', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      event.currentTarget.reset();
      $('#leaderCommunities').innerHTML = '';
      addCommunityRow();
      await loadData();
      toast('团长已保存');
    } catch (error) {
      toast(error.message);
    }
  });

  $('#productForm').addEventListener('submit', async event => {
    event.preventDefault();
    try {
      await request('/api/products', {
        method: 'POST',
        body: JSON.stringify(formPayload(event.currentTarget))
      });
      event.currentTarget.reset();
      await loadData();
      toast('商品已上架');
    } catch (error) {
      toast(error.message);
    }
  });

  $('#orderForm').addEventListener('submit', async event => {
    event.preventDefault();
    try {
      const base = formPayload(event.currentTarget);
      const leaderSelect = $('#orderLeaderSelect');
      const selectedOption = leaderSelect.options[leaderSelect.selectedIndex];
      const communityId = selectedOption ? Number(selectedOption.dataset.communityId || 0) : 0;
      const payload = {
        leaderId: Number(base.leaderId),
        communityId,
        customerName: base.customerName,
        customerPhone: base.customerPhone,
        pickupTime: base.pickupTime,
        items: collectOrderItems()
      };
      if (!payload.communityId) {
        toast('请选择社区和团长');
        return;
      }
      await submitOrderWithConfirm(payload);
    } catch (error) {
      toast(error.message);
    }
  });

  $('#addItem').addEventListener('click', addOrderItem);

  $('#orderList').addEventListener('click', async event => {
    const id = event.target.dataset.advance;
    if (!id) {
      return;
    }
    try {
      await request(`/api/orders/${id}/advance`, { method: 'PATCH' });
      await loadData();
      toast('订单状态已更新');
    } catch (error) {
      toast(error.message);
    }
  });
}

async function init() {
  bindTabs();
  bindCommunityForms();
  bindOrderCommunityChange();
  bindFilters();
  bindModal();
  bindForms();
  addOrderItem();
  await loadData();
}

init().catch(error => toast(error.message));
