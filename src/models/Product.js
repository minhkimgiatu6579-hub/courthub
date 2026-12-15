const { Schema, model } = require('mongoose');

module.exports = model('Product', new Schema({
  name:        { type: String, required: true },
  slug:        String,                                   // dùng cho ảnh: /images/products/<slug>.jpg
  brand:       String,
  sport:       { type: String, enum: ['badminton', 'pickleball'], required: true },
  level:       { type: String, enum: ['beginner', 'intermediate', 'advanced'], required: true },
  style:       { type: String, enum: ['attack', 'control', 'all-round'], required: true },
  price:       { type: Number, required: true },
  weight:      Number,
  stock:       { type: Number, default: 0, min: 0 },
  description: String,
  specs:       [{ label: String, value: String }],         // thông số kỹ thuật
  image:       String
}, { timestamps: true }));
