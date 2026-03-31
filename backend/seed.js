require('dotenv').config();
const mongoose = require('mongoose');
const { Zone, Responder, Resource, Incident, AuditLog } = require('./models');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/rerdms';

const seedData = async () => {
  try {
    await mongoose.connect(MONGO_URI);
    console.log('Connected for seeding...');

    // Clear existing data
    await Promise.all([
      Zone.deleteMany({}),
      Responder.deleteMany({}),
      Resource.deleteMany({}),
      Incident.deleteMany({}),
      AuditLog.deleteMany({})
    ]);

    // 1. Zones
    const zones = await Zone.insertMany([
      {
        zone_name: 'Downtown Central',
        zone_type: 'URBAN',
        risk_level: 'HIGH',
        boundary: {
          type: 'Polygon',
          coordinates: [[
            [80.2600, 13.0700],
            [80.3000, 13.0700],
            [80.3000, 13.1000],
            [80.2600, 13.1000],
            [80.2600, 13.0700]
          ]]
        }
      },
      {
        zone_name: 'Industrial North',
        zone_type: 'INDUSTRIAL',
        risk_level: 'CRITICAL',
        boundary: {
          type: 'Polygon',
          coordinates: [[
            [80.2400, 13.1100],
            [80.2800, 13.1100],
            [80.2800, 13.1400],
            [80.2400, 13.1400],
            [80.2400, 13.1100]
          ]]
        }
      }
    ]);
    console.log('Added Zones');

    // 2. Responders
    const responders = await Responder.insertMany([
      {
        name: 'Fire Unit FT-07',
        unit_type: 'FIRE_TRUCK',
        status: 'available',
        location: { type: 'Point', coordinates: [80.2707, 13.0827] },
        contact: { phone: '+919988776655', radio_channel: 'CH-1' }
      },
      {
        name: 'Ambulance AMB-12',
        unit_type: 'AMBULANCE',
        status: 'available',
        location: { type: 'Point', coordinates: [80.2805, 13.0900] },
        contact: { phone: '+919988776611', radio_channel: 'CH-2' }
      },
      {
        name: 'Rescue R-01',
        unit_type: 'RESCUE_TEAM',
        status: 'available',
        location: { type: 'Point', coordinates: [80.2650, 13.0750] },
        contact: { phone: '+919988776622', radio_channel: 'CH-3' }
      },
      {
        name: 'Police Patrol P-05',
        unit_type: 'POLICE',
        status: 'available',
        location: { type: 'Point', coordinates: [80.2500, 13.0800] },
        contact: { phone: '+919988776699', radio_channel: 'CH-P' }
      }
    ]);
    console.log('Added Responders');

    // 3. Resources
    const resources = await Resource.insertMany([
      {
        name: 'Water Tanker WT-01',
        type: 'VEHICLE',
        quantity: { total: 5, available: 5 },
        status: 'operational',
        location: { name: 'Station A', type: 'STAGING_AREA' }
      },
      {
        name: 'Medical Kit Alpha',
        type: 'MEDICAL_KIT',
        quantity: { total: 20, available: 20 },
        status: 'operational',
        location: { name: 'General Hospital', type: 'HOSPITAL' }
      }
    ]);
    console.log('Added Resources');

    console.log('Seeding complete!');
    process.exit(0);
  } catch (err) {
    console.error('Seeding error:', err);
    process.exit(1);
  }
};

seedData();
