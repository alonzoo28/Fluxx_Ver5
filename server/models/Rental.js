import mongoose from 'mongoose';

const rentalSchema = new mongoose.Schema({
  equipment: { type: mongoose.Schema.Types.ObjectId, ref: 'Equipment', required: true },
  equipmentName: { type: String, required: true },
  customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  customerName: { type: String, required: true, trim: true, maxlength: 100 },
  customerEmail: { type: String, required: true, trim: true, lowercase: true, maxlength: 180 },
  customerPhone: { type: String, required: true, trim: true, maxlength: 30 },
  customerAddress: { type: String, required: true, trim: true, maxlength: 300 },
  paymentProofImage: {
    type: String,
    required: true,
    maxlength: 7100000,
    validate: {
      validator: value => /^data:image\/(jpeg|png|webp);base64,/.test(value),
      message: 'Payment proof must be a JPG, PNG, or WebP image.'
    }
  },
  startDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  endDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  days: { type: Number, required: true, min: 1 },
  totalAmount: { type: Number, required: true, min: 1 },
  status: { type: String, enum: ['Requested', 'Confirmed', 'Returned', 'Cancelled'], default: 'Requested' }
}, { timestamps: true, versionKey: false });

export default mongoose.model('Rental', rentalSchema);
