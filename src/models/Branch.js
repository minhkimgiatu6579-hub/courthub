const { Schema, model } = require('mongoose');

module.exports = model('Branch', new Schema({
  name:    { type: String, required: true },
  address: String,
  lat:     Number,
  lng:     Number
}, { timestamps: true }));