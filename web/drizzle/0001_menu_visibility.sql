CREATE TABLE menu_visibility (
  dish_id TEXT PRIMARY KEY NOT NULL,
  hidden INTEGER NOT NULL CHECK (hidden IN (0, 1))
);
