const { Schema, model } = require('mongoose');

module.exports = model('Court', new Schema({
  name:         { type: String, required: true },
  branch:       { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
  sport:        { type: String, enum: ['badminton', 'pickleball', 'football'], required: true },
  indoor:       { type: Boolean, default: true },
  pricePerHour: { type: Number, required: true },
  peakPrice:    { type: Number, required: true },
  image:        String,
  openHour:     { type: Number, default: 6 },
  closeHour:    { type: Number, default: 22 },
  status:       { type: String, enum: ['active', 'hidden'], default: 'active' }
}, { timestamps: true }));