import mongoose from 'mongoose';

const equipmentSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  brand: { type: String, required: true, trim: true, maxlength: 60 },
  category: { type: String, required: true, enum: ['Mirrorless', 'DSLR', 'Video', 'Lighting', 'Audio', 'Lens', 'Accessories'] },
  description: { type: String, required: true, trim: true, maxlength: 500 },
  pricePerDay: { type: Number, required: true, min: 1 },
  stock: { type: Number, required: true, min: 0, validate: Number.isInteger },
  rating: { type: Number, min: 0, max: 5, default: 4.8 },
  badge: { type: String, default: 'Ready to rent', maxlength: 40 },
  color: { type: String, default: 'sage', enum: ['sage', 'sand', 'rose', 'blue', 'lavender', 'yellow'] },
  icon: { type: String, default: '📷', maxlength: 8 },
  imageData: {
    type: String,
    default: '',
    maxlength: 7100000,
    validate: {
      validator: value => !value || /^data:image\/(jpeg|png|webp);base64,/.test(value),
      message: 'Equipment image must be a JPG, PNG, or WebP data URL.'
    }
  }
}, { timestamps: true, versionKey: false });

export default mongoose.model('Equipment', equipmentSchema);
