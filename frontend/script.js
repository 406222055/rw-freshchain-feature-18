const state = {
  suppliers: [],
  products: [],
  leaders: [],
  orders: [],
  summary: {},
  pickingList: []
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
    throw new Error(payload.error || '请求失败');
  }
  return payload;
}

function formPayload(form) {
  return Object.fromEntries(new FormData(form).entries());
}

async function loadData() {
  const payload = await request('/api/bootstrap');
  Object.assign(state, payload);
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
  const leaderOptions = state.leaders
    .map(item => `<option value="${item.id}">${item.name}｜${item.community}</option>`)
    .join('');

  $('[name="supplierId"]', $('#productForm')).innerHTML = supplierOptions;
  $('[name="leaderId"]', $('#orderForm')).innerHTML = leaderOptions;
  $all('.order-product').forEach(select => {
    const currentValue = select.value;
    select.innerHTML = productOptions();
    if (currentValue) {
      select.value = currentValue;
    }
  });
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

function renderPicking() {
  $('#pickingRows').innerHTML = state.pickingList.length
    ? state.pickingList
        .map(
          item => `
            <tr>
              <td>${item.productName}</td>
              <td>${item.supplierName}</td>
              <td>${item.quantity} ${item.unit}</td>
              <td>${item.orderCount}</td>
            </tr>
          `
        )
        .join('')
    : '<tr><td colspan="4">暂无待分拣商品</td></tr>';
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

function renderOrders() {
  $('#orderList').innerHTML = state.orders.length
    ? state.orders
        .map(
          order => `
            <article class="order-card">
              <div class="order-top">
                <div>
                  <h3>${order.orderNo}</h3>
                  <p>${order.customerName}｜${order.customerPhone}</p>
                  <p>${order.leaderName} · ${order.community}｜${order.pickupTime}</p>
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
      leader => `
        <article class="list-item">
          <h3>${leader.name} · ${leader.community}</h3>
          <p>${leader.phone}｜${leader.address}</p>
        </article>
      `
    )
    .join('');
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
      await request('/api/leaders', {
        method: 'POST',
        body: JSON.stringify(formPayload(event.currentTarget))
      });
      event.currentTarget.reset();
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
      const payload = {
        ...formPayload(event.currentTarget),
        items: collectOrderItems()
      };
      await request('/api/orders', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      event.currentTarget.reset();
      $('#orderItems').innerHTML = '';
      addOrderItem();
      await loadData();
      toast('订单已提交');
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
  bindForms();
  addOrderItem();
  await loadData();
}

init().catch(error => toast(error.message));
