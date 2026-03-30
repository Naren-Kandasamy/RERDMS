const mongoose = require('mongoose');

// --- Helper Schemas ---
const locationSchema = new mongoose.Schema({
  type: { type: String, enum: ['Point'], default: 'Point' },
  coordinates: { type: [Number], required: true } // [longitude, latitude]
});

const activityLogSchema = new mongoose.Schema({
  timestamp: { type: Date, default: Date.now },
  action: String,
  performed_by: String,
  notes: String
}, { _id: false });

const dispatchSnapshotSchema = new mongoose.Schema({
  dispatch_id: mongoose.Schema.Types.ObjectId,
  responder_id: mongoose.Schema.Types.ObjectId,
  resource_id: mongoose.Schema.Types.ObjectId,
  assigned_at: { type: Date, default: Date.now },
  released_at: Date,
  status: { type: String, enum: ['active', 'completed', 'cancelled'], default: 'active' }
}, { _id: false });

const emergencyCallSchema = new mongoose.Schema({
  caller_name: String,
  caller_phone: String,
  received_at: { type: Date, default: Date.now },
  duration_seconds: Number,
  transcript: {
    text: String,
    keywords: [String],
    priority_score: Number
  }
}, { _id: false });

// --- Primary Collections ---

// 1. Incidents
const incidentSchema = new mongoose.Schema({
  incident_type: { type: String, enum: ['FIRE', 'MEDICAL', 'ACCIDENT', 'FLOOD', 'CRIME', 'OTHER'], required: true },
  severity: { type: Number, min: 1, max: 5, required: true },
  status: { type: String, enum: ['open', 'in_progress', 'resolved', 'closed'], default: 'open' },
  location: { type: locationSchema, required: true },
  reported_at: { type: Date, default: Date.now },
  resolved_at: Date,
  emergency_call: emergencyCallSchema,
  zone: {
    zone_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Zone' },
    zone_name: String,
    risk_level: String
  },
  assigned_responders: [{
    responder_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Responder' },
    name: String,
    unit_type: String
  }],
  dispatches: [dispatchSnapshotSchema],
  activity_log: [activityLogSchema]
});

incidentSchema.index({ location: '2dsphere' });
incidentSchema.index({ status: 1, severity: -1 });

// 2. Responders
const responderSchema = new mongoose.Schema({
  name: { type: String, required: true },
  unit_type: { type: String, enum: ['FIRE_TRUCK', 'AMBULANCE', 'POLICE', 'RESCUE_TEAM', 'HAZMAT'], required: true },
  status: { type: String, enum: ['available', 'dispatched', 'off_duty', 'maintenance'], default: 'available' },
  location: { type: locationSchema, required: true },
  last_location_update: { type: Date, default: Date.now },
  contact: {
    phone: String,
    radio_channel: String,
    email: String
  },
  certifications: [{
    name: String,
    issued_at: Date,
    expires_at: Date
  }],
  current_incident_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Incident' }
});

responderSchema.index({ location: '2dsphere' });
responderSchema.index({ status: 1, unit_type: 1 });

// 3. Resources
const resourceSchema = new mongoose.Schema({
  name: { type: String, required: true },
  type: { type: String, enum: ['VEHICLE', 'MEDICAL_KIT', 'FIRE_EQUIPMENT', 'COMMUNICATION', 'OTHER'], required: true },
  quantity: {
    total: { type: Number, required: true },
    available: { type: Number, required: true }
  },
  status: { type: String, enum: ['operational', 'in_use', 'maintenance', 'decommissioned'], default: 'operational' },
  location: {
    location_id: mongoose.Schema.Types.ObjectId,
    name: String,
    type: { type: String }
  }
});

resourceSchema.index({ type: 1, status: 1 });

// 4. Zones
const zoneSchema = new mongoose.Schema({
  zone_name: { type: String, required: true, unique: true },
  zone_type: { type: String, enum: ['URBAN', 'SUBURBAN', 'INDUSTRIAL', 'COASTAL', 'RURAL'] },
  risk_level: { type: String, enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] },
  boundary: {
    type: { type: String, enum: ['Polygon'], default: 'Polygon' },
    coordinates: { type: [[[Number]]], required: true } // [[[long, lat], ...]]
  }
});

zoneSchema.index({ boundary: '2dsphere' });

// 5. Audit Logs
const auditLogSchemaFull = new mongoose.Schema({
  entity_type: { type: String, enum: ['INCIDENT', 'RESPONDER', 'RESOURCE', 'DISPATCH', 'ZONE'], required: true },
  entity_id: { type: mongoose.Schema.Types.ObjectId, required: true },
  action: { type: String, required: true },
  changed_by: String,
  timestamp: { type: Date, default: Date.now },
  before_state: mongoose.Schema.Types.Mixed,
  after_state: mongoose.Schema.Types.Mixed
});

auditLogSchemaFull.index({ entity_type: 1, entity_id: 1, timestamp: -1 });

// 6. Maintenance Logs
const maintenanceLogSchema = new mongoose.Schema({
  resource_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Resource', required: true },
  maintenance_date: { type: Date, default: Date.now },
  description: String,
  technician: String,
  outcome: { type: String, enum: ['pass', 'fail', 'deferred'], default: 'pass' }
});

maintenanceLogSchema.index({ resource_id: 1, maintenance_date: -1 });

// Export Models
module.exports = {
  Incident: mongoose.model('Incident', incidentSchema),
  Responder: mongoose.model('Responder', responderSchema),
  Resource: mongoose.model('Resource', resourceSchema),
  Zone: mongoose.model('Zone', zoneSchema),
  AuditLog: mongoose.model('AuditLog', auditLogSchemaFull),
  MaintenanceLog: mongoose.model('MaintenanceLog', maintenanceLogSchema)
};
