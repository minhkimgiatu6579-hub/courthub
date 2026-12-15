const { Schema, model } = require('mongoose');

const schema = new Schema({
  name:         { type: String, required: true, trim: true },
  branch:       { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
  sport:        { type: String, enum: ['badminton', 'pickleball', 'football'], required: true },
  indoor:       { type: Boolean, default: true },
  pricePerHour: { type: Number, required: true, min: 0 },
  peakPrice:    { type: Number, required: true, min: 0 },
  image:        String,
  openHour:     { type: Number, default: 6, min: 0, max: 23 },
  closeHour:    { type: Number, default: 22, min: 1, max: 24 },
  status:       { type: String, enum: ['active', 'hidden'], default: 'active' }
}, { timestamps: true });

schema.index({ branch: 1, sport: 1 });

module.exports = model('Court', schema);
