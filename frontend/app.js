const API_BASE = 'http://127.0.0.1:5002/api';
let map, markers = [];
let modalMap, modalMarker;

// --- Module A: Icon config maps (type → FA icon, status → color) ---
const INCIDENT_TYPE_ICON = {
    FIRE:     { fa: 'fa-fire',              color: '#ff6b35' },
    MEDICAL:  { fa: 'fa-heart-pulse',       color: '#e05ce2' },
    ACCIDENT: { fa: 'fa-car-burst',         color: '#f0a500' },
    FLOOD:    { fa: 'fa-water',             color: '#388bfd' },
    CRIME:    { fa: 'fa-shield-halved',     color: '#3b82f6' },
    OTHER:    { fa: 'fa-exclamation-circle', color: '#aaaaaa' }
};

const INCIDENT_STATUS_COLOR = {
    open:        '#f85149',  // red
    in_progress: '#e3b341',  // amber
    resolved:    '#3fb950',  // green
    closed:      '#6e7681'   // grey
};

// --- Module B: Type-aware dispatch routing table ---
const DISPATCH_ROUTING = {
    FIRE:     ['FIRE_TRUCK', 'RESCUE_TEAM'],
    MEDICAL:  ['AMBULANCE', 'RESCUE_TEAM'],
    ACCIDENT: ['AMBULANCE', 'POLICE', 'RESCUE_TEAM'],
    FLOOD:    ['RESCUE_TEAM', 'HAZMAT'],
    CRIME:    ['POLICE', 'RESCUE_TEAM'],
    OTHER:    ['FIRE_TRUCK', 'AMBULANCE', 'POLICE', 'RESCUE_TEAM', 'HAZMAT']
};

// --- Initialization ---
document.addEventListener('DOMContentLoaded', () => {
    initMap();
    initModalMap();
    updateTime();
    setInterval(updateTime, 1000);
    
    setupNavigation();
    setupEventListeners();

    fetchData();
    setInterval(fetchData, 5000); // Polling every 5s
});

function initMap() {
    map = L.map('map').setView([13.0827, 80.2707], 13);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
        subdomains: 'abcd',
        maxZoom: 20
    }).addTo(map);
}

function initModalMap() {
    modalMap = L.map('modal-map').setView([13.0827, 80.2707], 13);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
    }).addTo(modalMap);

    modalMarker = L.marker([13.0827, 80.2707], { draggable: true }).addTo(modalMap);

    modalMap.on('click', (e) => {
        const { lat, lng } = e.latlng;
        setModalLocation(lat, lng);
        modalMap.setView([lat, lng]);
    });

    modalMarker.on('dragend', (e) => {
        const { lat, lng } = e.target.getLatLng();
        setModalLocation(lat, lng);
        modalMap.setView([lat, lng]);
    });

    // Central UX fix: Panning the map keeps market centered and updates coordinates
    modalMap.on('move', () => {
        const { lat, lng } = modalMap.getCenter();
        modalMarker.setLatLng([lat, lng]);
        setModalLocation(lat, lng);
    });
}

function setModalLocation(lat, lng) {
    document.querySelector('input[name="lat"]').value = lat.toFixed(6);
    document.querySelector('input[name="lng"]').value = lng.toFixed(6);
    modalMarker.setLatLng([lat, lng]);
}

function updateTime() {
    const now = new Date();
    document.getElementById('current-time').innerText = now.toLocaleString();
}

// --- Data Fetching ---
async function fetchData() {
    try {
        const [incidents, respondersLoc, stats, allResponders, auditLogs] = await Promise.all([
            fetch(`${API_BASE}/incidents`).then(res => res.json()),
            fetch(`${API_BASE}/responders/nearby?lat=13.0827&lng=80.2707`).then(res => res.json()),
            fetch(`${API_BASE}/stats/zones`).then(res => res.json()),
            fetch(`${API_BASE}/responders`).then(res => res.json()),
            fetch(`${API_BASE}/audit`).then(res => res.json())
        ]);

        renderIncidents(incidents);
        renderMarkers(incidents, respondersLoc);
        renderStats(stats);
        renderAllIncidentsTable(incidents);
        renderRespondersTable(allResponders);
        renderAuditTable(auditLogs);
    } catch (err) {
        console.error('Fetch error:', err);
    }
}

// --- Rendering ---
function renderIncidents(incidents) {
    const list = document.getElementById('incident-list');
    const activeIncidents = incidents.filter(inc => inc.status !== 'resolved' && inc.status !== 'closed');
    console.log(`[UI] Rendering dashboard feed: ${activeIncidents.length} active, ${incidents.length - activeIncidents.length} filtered.`);

    list.innerHTML = activeIncidents.map(inc => `
        <div class="incident-item ${inc.severity >= 4 ? 'severe' : ''}" data-id="${inc._id}">
            <div class="incident-item-header">
                <strong>${inc.incident_type}</strong>
                <span class="severity-pill s${inc.severity}">LVL ${inc.severity}</span>
            </div>
            <div class="incident-item-body">
                <p><i class="fas fa-map-marker-alt"></i> ${inc.zone?.zone_name || 'Calculating Area...'}</p>
                <p><i class="fas fa-clock"></i> ${new Date(inc.reported_at).toLocaleTimeString()}</p>
                <p class="status-text">${inc.status.toUpperCase()}</p>
            </div>
            ${inc.status === 'open' ? `<button class="dispatch-mini-btn" onclick="openDispatch('${inc._id}')">DISPATCH</button>` : ''}
            ${inc.status === 'in_progress' ? `
                <div class="incident-actions">
                    <button class="action-btn btn-resolve" onclick="updateIncidentStatus('${inc._id}', 'resolved')">RESOLVE</button>
                    <button class="action-btn btn-close" onclick="updateIncidentStatus('${inc._id}', 'closed')">CLOSE</button>
                </div>
            ` : ''}
        </div>
    `).join('') || '<div class="empty">No active emergencies</div>';
}

function renderMarkers(incidents, responders) {
    // Clear old markers
    markers.forEach(m => map.removeLayer(m));
    markers = [];

    // Add Incident Markers — Module A: dynamicised icon by type + status
    incidents.forEach(inc => {
        const typeConf = INCIDENT_TYPE_ICON[inc.incident_type] || INCIDENT_TYPE_ICON.OTHER;
        const statusColor = INCIDENT_STATUS_COLOR[inc.status] || '#aaaaaa';
        const marker = L.marker([inc.location.coordinates[1], inc.location.coordinates[0]], {
            icon: L.divIcon({
                className: 'incident-marker-icon',
                html: `<i class="fas ${typeConf.fa}" style="color: ${statusColor}; font-size: 24px;" title="${inc.incident_type} — ${inc.status}"></i>`,
                iconSize: [24, 24],
                iconAnchor: [12, 12]
            })
        }).addTo(map).bindPopup(`<b>${inc.incident_type}</b><br>Severity: ${inc.severity}<br>Status: ${inc.status}`);
        markers.push(marker);
    });

    // Add Responder Markers
    responders.forEach(resp => {
        const marker = L.marker([resp.location.coordinates[1], resp.location.coordinates[0]], {
            icon: L.divIcon({
                className: 'responder-marker-icon',
                html: `<i class="fas fa-truck-medical" style="color: #388bfd; font-size: 20px;"></i>`,
                iconSize: [20, 20],
                iconAnchor: [10, 10]
            })
        }).addTo(map).bindPopup(`<b>${resp.name}</b><br>${resp.unit_type}<br>Status: ${resp.status}`);
        markers.push(marker);
    });
}

function renderStats(stats) {
    // Module E: use actual max count instead of hardcoded 10
    const maxCount = Math.max(...stats.map(s => s.count), 1);
    const container = document.getElementById('zone-stats');
    container.innerHTML = stats.map(s => `
        <div class="stat-row">
            <span class="stat-label">${s._id || 'Unknown Zone'}</span>
            <div class="stat-bar-container">
                <div class="stat-bar" style="width: ${(s.count / maxCount) * 100}%"></div>
            </div>
            <span class="stat-value">${s.count}</span>
        </div>
    `).join('') || '<p>No data</p>';
}

function renderAllIncidentsTable(incidents) {
    const tbody = document.querySelector('#all-incidents-table tbody');
    if (!tbody) return;
    tbody.innerHTML = incidents.map(inc => `
        <tr>
            <td>...${inc._id.substring(18)}</td>
            <td><span class="severity-pill s${inc.severity}">${inc.incident_type}</span></td>
            <td>LVL ${inc.severity}</td>
            <td>${inc.status.toUpperCase()}</td>
            <td>${new Date(inc.reported_at).toLocaleString()}</td>
            <td>${inc.resolved_at ? new Date(inc.resolved_at).toLocaleString() : '-'}</td>
        </tr>
    `).join('') || '<tr><td colspan="6">No incidents found</td></tr>';
}

function renderRespondersTable(responders) {
    const tbody = document.querySelector('#responders-table tbody');
    if (!tbody) return;
    tbody.innerHTML = responders.map(r => `
        <tr>
            <td><strong>${r.name}</strong></td>
            <td>${r.unit_type}</td>
            <td><span class="status-badge ${r.status === 'available' ? 'green' : ''}">${r.status}</span></td>
            <td>${r.contact?.phone || '-'}</td>
            <td>${r.current_incident_id ? '...' + r.current_incident_id.substring(18) : 'None'}</td>
        </tr>
    `).join('') || '<tr><td colspan="5">No responders found</td></tr>';
}

function renderAuditTable(logs) {
    const tbody = document.querySelector('#audit-table tbody');
    if (!tbody) return;
    tbody.innerHTML = logs.map(log => `
        <tr>
            <td>${new Date(log.timestamp).toLocaleString()}</td>
            <td><strong>${log.action}</strong></td>
            <td>${log.entity_type}</td>
            <td>...${log.entity_id.substring(18)}</td>
            <td>${log.changed_by || 'SYSTEM'}</td>
        </tr>
    `).join('') || '<tr><td colspan="5">No audit logs found</td></tr>';
}

// --- Event Listeners & Navigation ---
let pendingCoords = null; // Store coords for 'Register Unit' pre-filling

function switchTab(viewId) {
    const navItems = document.querySelectorAll('.nav-item');
    const sections = document.querySelectorAll('.view-section');

    navItems.forEach(nav => {
        if (nav.getAttribute('data-view') === viewId) {
            nav.classList.add('active');
        } else {
            nav.classList.remove('active');
        }
    });

    sections.forEach(sec => {
        if (sec.id === `view-${viewId}`) {
            sec.style.display = 'block';
            if (viewId === 'dashboard' && map) setTimeout(() => map.invalidateSize(), 150);
        } else {
            sec.style.display = 'none';
        }
    });

    // Handle pre-filling for Register Unit tab
    if (viewId === 'register-unit' && pendingCoords) {
        document.querySelector('input[name="reg_lat"]').value = pendingCoords.lat;
        document.querySelector('input[name="reg_lng"]').value = pendingCoords.lng;
        pendingCoords = null; // Clear after use
    }
}

function setupNavigation() {
    const navItems = document.querySelectorAll('.nav-item');
    navItems.forEach(item => {
        item.addEventListener('click', () => {
            const viewId = item.getAttribute('data-view');
            switchTab(viewId);
        });
    });
}

function setupEventListeners() {
    const modal = document.getElementById('emergency-modal');
    const btn = document.getElementById('report-emergency-btn');
    const span = document.getElementsByClassName('close')[0];

    // Register Unit Form
    const regForm = document.getElementById('register-unit-form');
    if (regForm) {
        regForm.onsubmit = async (e) => {
            e.preventDefault();
            const formData = new FormData(e.target);
            const data = {
                name: formData.get('reg_name'),
                unit_type: formData.get('reg_type'),
                contact: { phone: formData.get('reg_phone') },
                location: {
                    type: 'Point',
                    coordinates: [parseFloat(formData.get('reg_lng')), parseFloat(formData.get('reg_lat'))]
                }
            };

            try {
                const res = await fetch(`${API_BASE}/responders`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data)
                });
                if (res.ok) {
                    alert('SUCCESS: Responder registered. You can now return to the dashboard.');
                    e.target.reset();
                    fetchData();
                    switchTab('responders');
                } else {
                    const contentType = res.headers.get('content-type');
                    if (contentType && contentType.includes('application/json')) {
                        const err = await res.json();
                        alert(`RERDMS v2 ERR: Failed to register responder: ${err.error || 'Unknown server error'}`);
                    } else {
                        const html = await res.text();
                        console.error('[DIAGNOSTIC] Received non-JSON response:', html);
                        alert(`RERDMS v2 ERR: Server returned HTML instead of JSON. Snippet: ${html.substring(0, 100)}...`);
                    }
                }
            } catch (err) {
                console.error('[DIAGNOSTIC] Connection Error:', err);
                alert(`RERDMS v2 CONN FAIL: ${err.name} - ${err.message}. Ensure the backend server is running on port 5002.`);
            }
        };
    }

    btn.onclick = () => {
        modal.style.display = 'block';
        setTimeout(() => modalMap.invalidateSize(), 100);
    };
    span.onclick = () => modal.style.display = 'none';
    window.onclick = (event) => { if (event.target == modal) modal.style.display = 'none'; };

    document.getElementById('emergency-form').onsubmit = async (e) => {
        e.preventDefault();
        const formData = new FormData(e.target);
        
        const name = formData.get('caller_name').trim();
        const phone = formData.get('caller_phone').trim();
        const transcript = formData.get('transcript').trim();

        // Validation
        if (name.length < 2) {
            alert("Caller name is too short.");
            return;
        }
        if (transcript.length < 10) {
            alert("Emergency description is too short (min 10 characters). Please provide more detail.");
            return;
        }

        const data = {
            caller_name: name,
            caller_phone: phone,
            incident_type: formData.get('incident_type'),
            severity: parseInt(formData.get('severity')),
            location: {
                type: 'Point',
                coordinates: [parseFloat(formData.get('lng')), parseFloat(formData.get('lat'))]
            },
            transcript: {
                text: transcript
            }
        };

        try {
            const res = await fetch(`${API_BASE}/calls`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data)
            });
            if (res.ok) {
                modal.style.display = 'none';
                e.target.reset();
                fetchData();
            }
        } catch (err) {
            alert('Failed to report emergency');
        }
    };
}

// --- Dispatch & Update Logic ---
// Module B: Type-aware dispatch — fetches incident first, selects unit by type priority
async function openDispatch(incidentId) {
    try {
        const incident = await fetch(`${API_BASE}/incidents/${incidentId}`).then(r => r.json());
        const [lng, lat] = incident.location.coordinates;
        const preferredTypes = DISPATCH_ROUTING[incident.incident_type] || DISPATCH_ROUTING.OTHER;

        const confirmDispatch = confirm(
            `Dispatch nearest ${preferredTypes[0]} for ${incident.incident_type} emergency?`
        );
        if (!confirmDispatch) return;

        let responder = null;
        let matchedType = null;
        
        // Search Phase 1: Local (50km)
        for (const type of preferredTypes) {
            const candidates = await fetch(
                `${API_BASE}/responders/nearby?lat=${lat}&lng=${lng}&type=${type}&maxDistance=50000`
            ).then(r => r.json());
            if (candidates.length > 0) {
                responder = candidates[0];
                matchedType = type;
                break;
            }
        }

        // Search Phase 2: Handle Distance Issue
        if (!responder) {
            // Check if ANY available units exist globally for these types
            const allResponders = await fetch(`${API_BASE}/responders`).then(r => r.json());
            const globalAvailable = allResponders.filter(r => 
                r.status === 'available' && preferredTypes.includes(r.unit_type)
            );

            if (globalAvailable.length > 0) {
                const goToRegister = confirm(
                    `DISTANCE EXCEEDS RADIUS: No available units within 50km.\n\n` +
                    `There are available units further away (e.g. Chennai), but for this emergency, ` +
                    `you should create a local vehicle near the incident location.\n\n` +
                    `Would you like to go to the 'Register Unit' tab now?`
                );
                if (goToRegister) {
                    pendingCoords = { lat, lng };
                    switchTab('register-unit');
                }
            } else {
                alert(`No available units for a ${incident.incident_type} incident. All preferred types (${preferredTypes.join(', ')}) are currently busy globally.`);
            }
            return;
        }

        // Step 3: Dispatch the matched responder
        const res = await fetch(`${API_BASE}/dispatch`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                incident_id: incidentId,
                responder_id: responder._id,
                operator_id: 'OP_WEB_DASHBOARD'
            })
        });

        if (res.ok) {
            alert(`Dispatched ${responder.name} (${matchedType}) successfully!`);
            fetchData();
        } else {
            const err = await res.json();
            alert(`Dispatch failed: ${err.error}`);
        }
    } catch (err) {
        console.error('Dispatch error:', err);
        alert('Failed to dispatch. Check console for details.');
    }
}

async function updateIncidentStatus(incidentId, status) {
    try {
        const res = await fetch(`${API_BASE}/incidents/${incidentId}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status, operator_id: 'OP_WEB_DASHBOARD' })
        });
        if (res.ok) {
            fetchData();
        } else {
            alert("Failed to update status");
        }
    } catch (err) {
        console.error('Update status error:', err);
    }
}

window.openDispatch = openDispatch;
window.updateIncidentStatus = updateIncidentStatus;
