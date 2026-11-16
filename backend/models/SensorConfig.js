const mongoose = require('mongoose')

const sensorConfigSchema = new mongoose.Schema(
  {
    sensorKey: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    thresholds: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
)

module.exports = mongoose.model('SensorConfig', sensorConfigSchema)
