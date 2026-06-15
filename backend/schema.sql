CREATE TABLE suppliers (
  id INTEGER PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  contact_name VARCHAR(60) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  category VARCHAR(80) NOT NULL,
  settlement_cycle VARCHAR(40) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE products (
  id INTEGER PRIMARY KEY,
  supplier_id INTEGER NOT NULL,
  name VARCHAR(120) NOT NULL,
  category VARCHAR(80) NOT NULL,
  unit VARCHAR(30) NOT NULL,
  purchase_price DECIMAL(10, 2) NOT NULL,
  sale_price DECIMAL(10, 2) NOT NULL,
  stock INTEGER NOT NULL DEFAULT 0,
  min_stock INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_products_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers(id),
  CONSTRAINT ck_products_status CHECK (status IN ('active', 'inactive'))
);

CREATE INDEX idx_products_supplier_id ON products(supplier_id);
CREATE INDEX idx_products_status ON products(status);

CREATE TABLE leaders (
  id INTEGER PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE leader_communities (
  id INTEGER PRIMARY KEY,
  leader_id INTEGER NOT NULL,
  name VARCHAR(120) NOT NULL,
  address VARCHAR(200) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_leader_communities_leader FOREIGN KEY (leader_id) REFERENCES leaders(id)
);

CREATE INDEX idx_leader_communities_leader_id ON leader_communities(leader_id);
CREATE INDEX idx_leader_communities_name ON leader_communities(name);

CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  order_no VARCHAR(40) NOT NULL UNIQUE,
  leader_id INTEGER NOT NULL,
  community_id INTEGER NOT NULL,
  customer_name VARCHAR(80) NOT NULL,
  customer_phone VARCHAR(30) NOT NULL,
  pickup_time VARCHAR(80) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT '待分拣',
  total_amount DECIMAL(10, 2) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_orders_leader FOREIGN KEY (leader_id) REFERENCES leaders(id),
  CONSTRAINT fk_orders_community FOREIGN KEY (community_id) REFERENCES leader_communities(id),
  CONSTRAINT ck_orders_status CHECK (status IN ('待分拣', '已分拣', '配送中', '已签收', '已取消'))
);

CREATE INDEX idx_orders_leader_id ON orders(leader_id);
CREATE INDEX idx_orders_community_id ON orders(community_id);
CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_orders_created_at ON orders(created_at);

CREATE TABLE order_items (
  id INTEGER PRIMARY KEY,
  order_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  community_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL,
  unit_price DECIMAL(10, 2) NOT NULL,
  subtotal DECIMAL(10, 2) NOT NULL,
  CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_order_items_product FOREIGN KEY (product_id) REFERENCES products(id),
  CONSTRAINT fk_order_items_community FOREIGN KEY (community_id) REFERENCES leader_communities(id),
  CONSTRAINT ck_order_items_quantity CHECK (quantity > 0)
);

CREATE INDEX idx_order_items_order_id ON order_items(order_id);
CREATE INDEX idx_order_items_product_id ON order_items(product_id);
CREATE INDEX idx_order_items_community_id ON order_items(community_id);

INSERT INTO suppliers (id, name, contact_name, phone, category, settlement_cycle) VALUES
(1, '青禾蔬菜合作社', '周青', '13800010001', '蔬菜', '周结'),
(2, '海湾冷链配送', '林晓', '13800010002', '肉禽水产', '半月结'),
(3, '晨光乳品仓', '许晨', '13800010003', '乳品烘焙', '月结');

INSERT INTO products (id, supplier_id, name, category, unit, purchase_price, sale_price, stock, min_stock, status) VALUES
(1, 1, '本地番茄 2斤装', '蔬菜', '份', 6.80, 9.90, 120, 30, 'active'),
(2, 1, '有机生菜 500g', '蔬菜', '份', 4.20, 6.90, 80, 25, 'active'),
(3, 2, '冷鲜鸡腿 1kg', '肉禽水产', '份', 18.00, 25.90, 45, 20, 'active'),
(4, 3, '原味酸奶 12杯', '乳品烘焙', '箱', 28.00, 39.90, 18, 20, 'active');

INSERT INTO leaders (id, name, phone) VALUES
(1, '李芳', '13900020001'),
(2, '王敏', '13900020002');

INSERT INTO leader_communities (id, leader_id, name, address) VALUES
(1, 1, '锦绣花园', '锦绣花园北门自提点'),
(2, 1, '翠湖天地', '翠湖天地 2 号门物业旁'),
(3, 2, '星河湾', '星河湾 3 栋架空层'),
(4, 2, '锦绣花园', '锦绣花园南门快递柜旁');
