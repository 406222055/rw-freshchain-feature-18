const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const PORT = Number(process.env.PORT || 5178);
const DATA_FILE = path.join(__dirname, 'data.json');
const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');

const STATUS_FLOW = ['待分拣', '已分拣', '配送中', '已签收'];

function readData() {
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}

function writeData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function sendError(res, statusCode, message) {
  sendJson(res, statusCode, { error: message });
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 1024 * 1024) {
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!body) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

function nextId(items) {
  return items.length ? Math.max(...items.map(item => Number(item.id))) + 1 : 1;
}

function enrichOrder(order, data) {
  const leader = data.leaders.find(item => item.id === order.leaderId);
  const items = order.items.map(item => {
    const product = data.products.find(productItem => productItem.id === item.productId);
    return {
      ...item,
      productName: product ? product.name : '未知商品',
      unit: product ? product.unit : ''
    };
  });

  return {
    ...order,
    leaderName: leader ? leader.name : '未知团长',
    community: leader ? leader.community : '',
    address: leader ? leader.address : '',
    items
  };
}

function buildSummary(data) {
  const pendingOrders = data.orders.filter(order => order.status === '待分拣');
  const activeProducts = data.products.filter(product => product.status === 'active');
  const lowStockProducts = data.products.filter(product => product.stock <= product.minStock);
  const totalSales = data.orders
    .filter(order => order.status !== '已取消')
    .reduce((sum, order) => sum + Number(order.totalAmount), 0);

  return {
    orderCount: data.orders.length,
    pendingPickCount: pendingOrders.length,
    totalSales: Number(totalSales.toFixed(2)),
    activeProductCount: activeProducts.length,
    lowStockCount: lowStockProducts.length
  };
}

function buildPickingList(data) {
  const rows = new Map();

  data.orders
    .filter(order => ['待分拣', '已分拣'].includes(order.status))
    .forEach(order => {
      order.items.forEach(item => {
        const product = data.products.find(productItem => productItem.id === item.productId);
        if (!product) {
          return;
        }
        const current = rows.get(product.id) || {
          productId: product.id,
          productName: product.name,
          category: product.category,
          unit: product.unit,
          quantity: 0,
          orderCount: 0,
          supplierName: ''
        };
        const supplier = data.suppliers.find(supplierItem => supplierItem.id === product.supplierId);
        current.quantity += Number(item.quantity);
        current.orderCount += 1;
        current.supplierName = supplier ? supplier.name : '';
        rows.set(product.id, current);
      });
    });

  return Array.from(rows.values()).sort((a, b) => b.quantity - a.quantity);
}

function validateRequired(payload, fields) {
  const missing = fields.filter(field => {
    const value = payload[field];
    return value === undefined || value === null || String(value).trim() === '';
  });
  return missing;
}

function createSupplier(data, payload) {
  const missing = validateRequired(payload, ['name', 'contactName', 'phone', 'category', 'settlementCycle']);
  if (missing.length) {
    throw new Error(`缺少字段：${missing.join(', ')}`);
  }

  const supplier = {
    id: nextId(data.suppliers),
    name: String(payload.name).trim(),
    contactName: String(payload.contactName).trim(),
    phone: String(payload.phone).trim(),
    category: String(payload.category).trim(),
    settlementCycle: String(payload.settlementCycle).trim()
  };
  data.suppliers.push(supplier);
  return supplier;
}

function createProduct(data, payload) {
  const missing = validateRequired(payload, ['supplierId', 'name', 'category', 'unit', 'purchasePrice', 'salePrice', 'stock', 'minStock']);
  if (missing.length) {
    throw new Error(`缺少字段：${missing.join(', ')}`);
  }

  const supplierId = Number(payload.supplierId);
  if (!data.suppliers.some(supplier => supplier.id === supplierId)) {
    throw new Error('供应商不存在');
  }

  const product = {
    id: nextId(data.products),
    supplierId,
    name: String(payload.name).trim(),
    category: String(payload.category).trim(),
    unit: String(payload.unit).trim(),
    purchasePrice: Number(payload.purchasePrice),
    salePrice: Number(payload.salePrice),
    stock: Number(payload.stock),
    minStock: Number(payload.minStock),
    status: payload.status === 'inactive' ? 'inactive' : 'active'
  };

  if ([product.purchasePrice, product.salePrice, product.stock, product.minStock].some(value => Number.isNaN(value))) {
    throw new Error('价格和库存必须是数字');
  }
  data.products.push(product);
  return product;
}

function createLeader(data, payload) {
  const missing = validateRequired(payload, ['name', 'community', 'phone', 'address']);
  if (missing.length) {
    throw new Error(`缺少字段：${missing.join(', ')}`);
  }

  const leader = {
    id: nextId(data.leaders),
    name: String(payload.name).trim(),
    community: String(payload.community).trim(),
    phone: String(payload.phone).trim(),
    address: String(payload.address).trim()
  };
  data.leaders.push(leader);
  return leader;
}

function createOrder(data, payload) {
  const missing = validateRequired(payload, ['leaderId', 'customerName', 'customerPhone', 'pickupTime']);
  if (missing.length) {
    throw new Error(`缺少字段：${missing.join(', ')}`);
  }
  if (!Array.isArray(payload.items) || payload.items.length === 0) {
    throw new Error('订单至少需要 1 个商品');
  }

  const leaderId = Number(payload.leaderId);
  if (!data.leaders.some(leader => leader.id === leaderId)) {
    throw new Error('团长不存在');
  }

  const orderItems = payload.items.map(item => {
    const productId = Number(item.productId);
    const quantity = Number(item.quantity);
    const product = data.products.find(productItem => productItem.id === productId);
    if (!product || product.status !== 'active') {
      throw new Error('订单中存在不可售商品');
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new Error('商品数量必须是正整数');
    }
    if (product.stock < quantity) {
      throw new Error(`${product.name} 库存不足`);
    }
    return {
      product,
      quantity,
      unitPrice: Number(product.salePrice)
    };
  });

  orderItems.forEach(item => {
    item.product.stock -= item.quantity;
  });

  const items = orderItems.map(item => ({
    productId: item.product.id,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    subtotal: Number((item.quantity * item.unitPrice).toFixed(2))
  }));
  const totalAmount = items.reduce((sum, item) => sum + item.subtotal, 0);
  const id = nextId(data.orders);
  const order = {
    id,
    orderNo: `FC${new Date().toISOString().slice(0, 10).replace(/-/g, '')}${String(id).padStart(4, '0')}`,
    leaderId,
    customerName: String(payload.customerName).trim(),
    customerPhone: String(payload.customerPhone).trim(),
    pickupTime: String(payload.pickupTime).trim(),
    status: '待分拣',
    totalAmount: Number(totalAmount.toFixed(2)),
    createdAt: new Date().toISOString(),
    items
  };

  data.orders.unshift(order);
  return enrichOrder(order, data);
}

function advanceOrder(data, orderId) {
  const order = data.orders.find(item => item.id === orderId);
  if (!order) {
    throw new Error('订单不存在');
  }
  const index = STATUS_FLOW.indexOf(order.status);
  if (index === -1 || index === STATUS_FLOW.length - 1) {
    return enrichOrder(order, data);
  }
  order.status = STATUS_FLOW[index + 1];
  return enrichOrder(order, data);
}

function sendStatic(req, res, pathname) {
  const normalizedPath = pathname === '/' ? '/index.html' : pathname;
  const filePath = path.normalize(path.join(FRONTEND_DIR, normalizedPath));
  if (!filePath.startsWith(FRONTEND_DIR)) {
    sendError(res, 403, '禁止访问');
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      sendError(res, 404, '文件不存在');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const typeMap = {
      '.html': 'text/html; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8'
    };
    res.writeHead(200, { 'Content-Type': typeMap[ext] || 'text/plain; charset=utf-8' });
    res.end(content);
  });
}

async function handleApi(req, res, pathname) {
  try {
    const data = readData();

    if (req.method === 'GET' && pathname === '/api/bootstrap') {
      sendJson(res, 200, {
        suppliers: data.suppliers,
        products: data.products,
        leaders: data.leaders,
        orders: data.orders.map(order => enrichOrder(order, data)),
        summary: buildSummary(data),
        pickingList: buildPickingList(data)
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/summary') {
      sendJson(res, 200, buildSummary(data));
      return;
    }

    if (req.method === 'POST' && pathname === '/api/suppliers') {
      const payload = await parseBody(req);
      const supplier = createSupplier(data, payload);
      writeData(data);
      sendJson(res, 201, supplier);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/products') {
      const payload = await parseBody(req);
      const product = createProduct(data, payload);
      writeData(data);
      sendJson(res, 201, product);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/leaders') {
      const payload = await parseBody(req);
      const leader = createLeader(data, payload);
      writeData(data);
      sendJson(res, 201, leader);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/orders') {
      const payload = await parseBody(req);
      const order = createOrder(data, payload);
      writeData(data);
      sendJson(res, 201, order);
      return;
    }

    const advanceMatch = pathname.match(/^\/api\/orders\/(\d+)\/advance$/);
    if (req.method === 'PATCH' && advanceMatch) {
      const order = advanceOrder(data, Number(advanceMatch[1]));
      writeData(data);
      sendJson(res, 200, order);
      return;
    }

    sendError(res, 404, '接口不存在');
  } catch (error) {
    sendError(res, 400, error.message || '请求处理失败');
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname.startsWith('/api/')) {
    handleApi(req, res, url.pathname);
    return;
  }
  sendStatic(req, res, url.pathname);
});

server.listen(PORT, () => {
  console.log(`rw-freshchain running at http://localhost:${PORT}`);
});
