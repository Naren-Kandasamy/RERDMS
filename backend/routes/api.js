const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { Incident, Responder, Resource, AuditLog, Zone, MaintenanceLog } = require('../models');

// 1. Create Incident from Emergency Call
router.post('/calls', async (req, res) => {
  try {
    const { caller_name, caller_phone, location, incident_type, severity, transcript } = req.body;

    // --- Sensical Input Validation ---
    const name = (caller_name || '').trim();
    const phone = (caller_phone || '').trim();
    const text = (transcript?.text || '').trim();

    if (name.length < 2) {
      return res.status(400).json({ error: 'Caller name must be at least 2 characters.' });
    }
    if (!/^\+?[\d\s\-]{10,15}$/.test(phone)) {
      return res.status(400).json({ error: 'Invalid phone number format. Minimum 10 digits required.' });
    }
    if (text.length < 10) {
      return res.status(400).json({ error: 'Emergency description is too short. Please provide more detail.' });
    }    
    // Find zone for the location using $geoIntersects
    const zone = await Zone.findOne({
      boundary: {
        $geoIntersects: {
          $geometry: {
            type: 'Point',
            coordinates: location.coordinates
          }
        }
      }
    });

    const incident = new Incident({
      incident_type,
      severity,
      location,
      emergency_call: {
        caller_name,
        caller_phone,
        transcript
      },
      zone: zone ? {
        zone_id: zone._id,
        zone_name: zone.zone_name,
        risk_level: zone.risk_level
      } : null,
      activity_log: [{
        action: 'INCIDENT_CREATED',
        performed_by: 'SYSTEM',
        notes: 'Auto-created from emergency call'
      }]
    });

    await incident.save();
    
    // Audit Log
    await new AuditLog({
      entity_type: 'INCIDENT',
      entity_id: incident._id,
      action: 'CREATE',
      after_state: incident
    }).save();

    res.status(201).json(incident);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 2. Get All Incidents (Feed)
router.get('/incidents', async (req, res) => {
  try {
    const { status, severity } = req.query;
    const filter = {};
    if (status) filter.status = status;
    if (severity) filter.severity = { $gte: parseInt(severity) };

    const incidents = await Incident.find(filter).sort({ severity: -1, reported_at: -1 });
    res.json(incidents);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2b. Module D — Get Single Incident by ID (required for type-aware dispatch)
router.get('/incidents/:id', async (req, res) => {
  try {
    const incident = await Incident.findById(req.params.id);
    if (!incident) return res.status(404).json({ error: 'Incident not found' });
    res.json(incident);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 3. Find Nearest Available Responders
router.get('/responders/nearby', async (req, res) => {
  try {
    const { lat, lng, type, maxDistance = 10000 } = req.query;
    const filter = {
      status: 'available',
      location: {
        $near: {
          $geometry: {
            type: 'Point',
            coordinates: [parseFloat(lng), parseFloat(lat)]
          },
          $maxDistance: parseInt(maxDistance)
        }
      }
    };
    if (type) filter.unit_type = type;

    const responders = await Responder.find(filter).limit(10);
    res.json(responders);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 3b. Get All Responders (for Responders Tab)
router.get('/responders', async (req, res) => {
  try {
    const responders = await Responder.find().sort({ unit_type: 1, name: 1 });
    res.json(responders);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3c. Register New Responder
router.post('/responders', async (req, res) => {
  try {
    console.log('[API] Registering responder:', req.body);
    const { name, unit_type, location, contact } = req.body;
    const responder = new Responder({
      name,
      unit_type,
      contact,
      location: {
        type: 'Point',
        coordinates: location.coordinates
      },
      status: 'available'
    });
    await responder.save();
    console.log('[API] Responder saved:', responder._id);
    
    // Audit Log for new responder
    await new AuditLog({
      entity_type: 'RESPONDER',
      entity_id: responder._id,
      action: 'CREATE',
      after_state: responder
    }).save();

    res.status(201).json(responder);
  } catch (err) {
    console.error('[API] Responder registration error:', err.message);
    res.status(400).json({ error: err.message });
  }
});

// 4. Atomic Dispatch (With Fallback for Standalone DB)
router.post('/dispatch', async (req, res) => {
  const { incident_id, responder_id, resource_id, operator_id } = req.body;
  
  const performDispatch = async (session = null) => {
    // 1. Claim Responder
    const responder = await Responder.findOneAndUpdate(
      { _id: responder_id, status: 'available' },
      { $set: { status: 'dispatched', current_incident_id: incident_id } },
      { session, new: true }
    );
    if (!responder) throw new Error('Responder not available');

    // 2. Decrement Resource (if provided)
    let resource = null;
    if (resource_id) {
      resource = await Resource.findOneAndUpdate(
        { _id: resource_id, 'quantity.available': { $gt: 0 } },
        { $inc: { 'quantity.available': -1 }, $set: { status: 'in_use' } },
        { session, new: true }
      );
      if (!resource) throw new Error('Resource not available');
    }

    // 3. Update Incident
    const dispatch_id = new mongoose.Types.ObjectId();
    const incident = await Incident.findByIdAndUpdate(
      incident_id,
      {
        $push: {
          dispatches: { dispatch_id, responder_id, resource_id, status: 'active' },
          assigned_responders: { responder_id, name: responder.name, unit_type: responder.unit_type },
          activity_log: {
            timestamp: new Date(),
            action: 'RESPONDER_DISPATCHED',
            performed_by: operator_id || 'OPERATOR_42',
            notes: `Unit ${responder.name} dispatched with ${resource ? resource.name : 'no resource'}`
          }
        },
        $set: { status: 'in_progress' }
      },
      { session, new: true }
    );

    // 4. Create Audit Log
    await new AuditLog({
      entity_type: 'DISPATCH',
      entity_id: dispatch_id,
      action: 'CREATE',
      changed_by: operator_id || 'OPERATOR_42',
      after_state: { incident_id, responder_id, resource_id }
    }).save({ session });

    return incident;
  };

  try {
    // Try with transaction first (best practice for Replica Sets)
    const session = await mongoose.startSession();
    try {
      session.startTransaction();
      const result = await performDispatch(session);
      await session.commitTransaction();
      res.json({ success: true, incident: result });
    } catch (txErr) {
      await session.abortTransaction();
      // If error is due to standalone DB (no replica set), fallback to non-transactional
      if (txErr.message.includes('replica set') || txErr.codeName === 'NotAReplicaSet') {
        const result = await performDispatch();
        res.json({ success: true, incident: result });
      } else {
        throw txErr;
      }
    } finally {
      session.endSession();
    }
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 5. Update Incident Status
// Module C — Fixes: (a) resolved_at never written, (b) responders never released on close
router.patch('/incidents/:id/status', async (req, res) => {
  try {
    const { status, operator_id, notes } = req.body;

    // Build update fields — write resolved_at timestamp when resolving
    const updateFields = { status };
    if (status === 'resolved') updateFields.resolved_at = new Date();

    const incident = await Incident.findByIdAndUpdate(
      req.params.id,
      {
        $set: updateFields,
        $push: {
          activity_log: {
            action: 'STATUS_CHANGE',
            performed_by: operator_id,
            notes: notes || `Status changed to ${status}`
          }
        }
      },
      { new: true }
    );

    if (!incident) return res.status(404).json({ error: 'Incident not found' });

    // --- Create Audit Log for Status Change ---
    await new AuditLog({
      entity_type: 'INCIDENT',
      entity_id: incident._id,
      action: 'UPDATE_STATUS',
      changed_by: operator_id || 'OPERATOR_42',
      after_state: { status: incident.status, resolved_at: incident.resolved_at }
    }).save();

    // Release all assigned responders back to 'available' on resolve or close
    if (status === 'resolved' || status === 'closed') {
      const responderIds = incident.assigned_responders.map(r => r.responder_id);
      if (responderIds.length > 0) {
        await Responder.updateMany(
          { _id: { $in: responderIds } },
          { $set: { status: 'available', current_incident_id: null } }
        );
      }
    }

    res.json(incident);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 6. Stats & Summary
router.get('/stats/zones', async (req, res) => {
  try {
    const stats = await Incident.aggregate([
      { $group: { _id: '$zone.zone_name', count: { $sum: 1 }, avgSeverity: { $avg: '$severity' } } },
      { $sort: { count: -1 } }
    ]);
    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 7. Get All Audit Logs (for Audit Logs Tab)
router.get('/audit', async (req, res) => {
  try {
    const logs = await AuditLog.find().sort({ timestamp: -1 }).limit(100);
    res.json(logs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
