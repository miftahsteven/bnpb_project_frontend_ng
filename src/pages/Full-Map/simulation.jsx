
import React, { useState, useEffect, useRef, useMemo } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Modal, ModalHeader, ModalBody, ModalFooter, Button, Label, Input, Row, Col, Spinner } from 'reactstrap';
import { Plus, X } from 'lucide-react';
import { toast } from "react-toastify";

// Hooks
import useRambu from '../../hooks/useRambu';
import useGeografis from '../../hooks/useGeografis';
import { useOptions, useCategories, useDisasterTypes, useModels, useCostSources } from '../../hooks/useOptions';

const MAPTILER_KEY = import.meta.env.VITE_APP_API_MAPTILER;
const styleUrl = `https://api.maptiler.com/maps/streets-v4/style.json?key=${MAPTILER_KEY}`;
import { apiUrl } from '../../lib/env';

import { useDispatch } from 'react-redux';
import { CHANGE_LAYOUT_WIDTH, SHOW_RIGHT_SIDEBAR } from '../../store/layout/actionTypes';
import { layoutWidthTypes } from '../../constants/layout';

const Simulation = () => {
    const dispatch = useDispatch();
    useEffect(() => {
        dispatch({ type: SHOW_RIGHT_SIDEBAR, payload: false });
        dispatch({ type: CHANGE_LAYOUT_WIDTH, payload: layoutWidthTypes.FLUID });
    }, []);

    const mapContainerRef = useRef(null);
    const mapRef = useRef(null);
    const markerRef = useRef(null);
    const popupRef = useRef(null);
    // const markersRef = useRef([]); // No longer needed with GeoJSON

    // Data Hooks
    const { createRambu } = useRambu(); // Only use createRambu
    const { getGeografis } = useGeografis();

    // Map State
    const [isZoomMax, setIsZoomMax] = useState(false);

    // Form State
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [addForm, setAddForm] = useState({
        categoryId: '',
        description: '',
        lat: '',
        lng: '',
        prov_id: '',
        city_id: '',
        district_id: '',
        subdistrict_id: '',
        disasterTypeId: '',
        model_id: '',
        cost_id: '',
        year: new Date().getFullYear(),
        isSimulation: 1, // Default for this page
        customLeafCount: 4
    });
    const [addFiles, setAddFiles] = useState([]);
    const [leaves, setLeaves] = useState([
        { categoryId: '', disasterTypeId: '' }
    ]);
    const updateLeaf = (index, data) => {
        setLeaves(prev => {
            const next = [...prev];
            next[index] = { ...next[index], ...data };
            return next;
        });
    };
    const [isSubmitting, setIsSubmitting] = useState(false);

    // Options for Form
    const { provOptions, cityOptions, districtOptions, subdistrictOptions } = useOptions({ 
        provId: addForm.prov_id, 
        cityId: addForm.city_id, 
        districtId: addForm.district_id,
        subdistrictId: addForm.subdistrict_id
    });
    const { options: categoryOptions } = useCategories();
    const { options: disasterTypeOptions } = useDisasterTypes();
    const { options: modelOptions } = useModels();
    const { options: costSourceOptions } = useCostSources();

    const currentYear = new Date().getFullYear();
    const yearOptions = [currentYear - 2, currentYear - 1, currentYear, currentYear + 1];

    // Fetch Rambu Data directly (FullMap style)
    const refreshRambu = async () => {
        try {
             const url = apiUrl('rambu?status=simulation');
             const authData = JSON.parse(localStorage.getItem('auth') || '{}');
             const token = authData?.token || '';

             const res = await fetch(url, { 
                 headers: { 
                     'cache-control': 'no-cache',
                     'x-api-key': import.meta.env.VITE_PUBLIC_API_KEY || '',
                     'Authorization': `Bearer ${token}`
                 } 
             });
             if (!res.ok) throw new Error(`HTTP ${res.status}`);
             const body = await res.json();
             
             let points = Array.isArray(body) ? body : (body?.data ?? []);
             points = points.filter(p => p.status === 'simulation');
             const features = points.map((p) => {
                const lon = typeof p?.lon === 'number' ? p.lon : (typeof p?.lng === 'number' ? p.lng : null);
                const lat = typeof p?.lat === 'number' ? p.lat : null;
                if (lon == null || lat == null) return null;
                
                // Check isSimulation from status, RambuProps or root
                const isSim = p.status === 'simulation' || p.RambuProps?.[0]?.isSimulation === 1 || p.RambuProps?.[0]?.isSimulation === true;

                return {
                    type: "Feature",
                    geometry: { type: "Point", coordinates: [lon, lat] },
                    properties: { 
                        id: p.id, 
                        title: p.name || "Rambu",
                        description: p?.description || "",
                        categoryName: p?.category?.name || "Rambu",
                        isSimulation: isSim,
                        status: p.status
                    },
                };
            }).filter(Boolean);

            const map = mapRef.current;
            const src = map?.getSource("rambu-source");
            if (src) {
                src.setData({ type: "FeatureCollection", features });
                
                // Optional: Fit bounds
                if (features.length > 0) {
                     const bounds = new maplibregl.LngLatBounds();
                     features.forEach((f) => bounds.extend(f.geometry.coordinates));
                     // Don't fit bounds on every refresh to avoid jumping, only if desired or first load
                     // map.fitBounds(bounds, { padding: 40, duration: 800 });
                }
            }

        } catch (e) {
            console.error("Failed load rambu:", e);
        }
    };

    // Initialize Map
    useEffect(() => {
        if (mapContainerRef.current && !mapRef.current) {
            const map = new maplibregl.Map({
                container: mapContainerRef.current,
                style: styleUrl,
                center: [118.0148634, -2.548926], // Indonesia Center
                zoom: 5,
            });

            map.addControl(new maplibregl.NavigationControl(), 'top-right');
            mapRef.current = map;

            map.on('load', async () => {
                 // Add Source
                 map.addSource("rambu-source", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
                 
                 // Add Layer
                 map.addLayer({
                    id: "rambu-layer",
                    type: "circle",
                    source: "rambu-source",
                    paint: {
                        "circle-radius": 6,
                        "circle-color": [
                            "case",
                            ["==", ["get", "isSimulation"], true], "#800080", // Purple for Simulation
                            "#3b82f6" // Blue for Existing
                        ],
                        "circle-stroke-width": 2,
                        "circle-stroke-color": [
                            "case",
                            ["==", ["get", "isSimulation"], true], "#ff0000", // Red outline for Simulation
                            "#ffffff" // White outline for Existing
                        ]
                    }
                 });

                 await refreshRambu();

                 // Popup for Rambu Layer
                 const popup = new maplibregl.Popup({ closeButton: true, closeOnClick: true, offset: 15 });
                 map.on("click", "rambu-layer", (e) => {
                    // Prevent map click (simulation marker) if clicking strictly on a point?
                    // e.originalEvent.stopPropagation() might be needed if they conflict, 
                    // but the click listener below is on 'map', this is on 'layer'. 
                    // Layer click fires first?
                    
                    const feature = e.features?.[0];
                    if (!feature) return;
                    
                    const { coordinates } = feature.geometry;
                    const props = feature.properties;
                    
                    const isSim = props.isSimulation;
                    
                    const html = `
                        <div class="p-1">
                            <b>${props.categoryName}</b><br/>
                            ${props.description || '-'}<br/>
                            <small style="color:${isSim ? 'purple' : 'gray'}">${isSim ? '● Simulasi' : '● Eksisting'}</small>
                        </div>
                    `;
                    
                    popup.setLngLat(coordinates).setHTML(html).addTo(map);
                 });
                 
                 map.on("mouseenter", "rambu-layer", () => (map.getCanvas().style.cursor = "pointer"));
                 map.on("mouseleave", "rambu-layer", () => (map.getCanvas().style.cursor = ""));
            });

            // Zoom Listener
            map.on('zoomend', () => {
                const z = map.getZoom();
                setIsZoomMax(z >= 14); 
            });
            
            // Click Listener (Click) for Simulation Marker
            map.on('click', async (e) => {
                // If we clicked on an existing rambu, the popup from 'rambu-layer' might open.
                // We should check if event.defaultPrevented or similar? 
                // MapLibre doesn't stop prop easily between layer and map click.
                // Simple hack: Check if we are hovering a feature
                const features = map.queryRenderedFeatures(e.point, { layers: ['rambu-layer'] });
                if (features.length > 0) return; // Clicked on existing point, don't drop marker

                const { lng, lat } = e.lngLat;
                
                // Clear existing temp marker
                if (markerRef.current) markerRef.current.remove();
                if (popupRef.current) popupRef.current.remove();

                // Create Marker: Orange with Black Outline
                const el = document.createElement('div');
                el.className = 'custom-marker-sim';
                el.style.backgroundColor = '#FFA500'; // Orange
                el.style.width = '20px';
                el.style.height = '20px';
                el.style.borderRadius = '50%';
                el.style.border = '2px solid black';
                el.style.cursor = 'pointer';

                const marker = new maplibregl.Marker({ element: el })
                    .setLngLat([lng, lat])
                    .addTo(map);
                
                markerRef.current = marker;

                // Show Loading Popup first
                const popupNode = document.createElement('div');
                popupNode.innerHTML = '<div class="p-2">Loading address...</div>';
                
                const popup = new maplibregl.Popup({ closeOnClick: false })
                    .setLngLat([lng, lat])
                    .setDOMContent(popupNode)
                    .addTo(map);
                
                popupRef.current = popup;

                // Fetch Geografis
                try {
                    const geo = await getGeografis(lat, lng);
                    
                    // Haversine distance calculator to check if point is in the ocean
                    const getDistance = (lat1, lon1, lat2, lon2) => {
                        const R = 6371; // Earth's radius in km
                        const dLat = (lat2 - lat1) * Math.PI / 180;
                        const dLon = (lon2 - lon1) * Math.PI / 180;
                        const a = 
                            Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
                            Math.sin(dLon / 2) * Math.sin(dLon / 2);
                        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
                        return R * c;
                    };

                    const distance = geo?.latitude && geo?.longitude 
                        ? getDistance(lat, lng, geo.latitude, geo.longitude)
                        : 999;
                    
                    const isOcean = distance > 10; // 10 km threshold

                    const contentDiv = document.createElement('div');
                    contentDiv.className = 'p-2';

                    if (isOcean) {
                        // Change temporary marker style to blocked (Red)
                        if (el) {
                            el.style.backgroundColor = '#ef4444'; // Bright Red
                            el.style.borderColor = '#7f1d1d'; // Dark Red
                        }

                        contentDiv.innerHTML = `
                            <div class="text-center p-1">
                                <div class="text-danger mb-2">
                                    <i class="fas fa-exclamation-triangle fa-2x animate-bounce text-danger"></i>
                                </div>
                                <h6 class="text-danger fw-bold mb-1" style="font-size: 0.85rem; color: #dc2626;">Lokasi di Luar Daratan!</h6>
                                <p class="text-muted mb-0" style="font-size: 0.75rem; max-width: 200px; line-height: 1.3;">
                                    Koordinat ini terdeteksi berada di <strong>Laut/Perairan</strong> (berjarak <strong>${distance.toFixed(1)} km</strong> dari daratan terdekat). Penempatan rambu simulasi hanya diperbolehkan di daratan.
                                </p>
                            </div>
                        `;
                    } else {
                        // Update Popup Content
                        const canAdd = map.getZoom() >= 14; 
                        
                        contentDiv.innerHTML = `
                            <div class="mb-2">
                                <strong>Koordinat:</strong><br/>
                                ${lat.toFixed(6)}, ${lng.toFixed(6)}
                            </div>
                            <div class="mb-2">
                                 <strong>Wilayah:</strong><br/>
                                 ${geo?.province || '-'}<br/>
                                 ${geo?.city || '-'}<br/>
                                 ${geo?.district || '-'}<br/>
                                 ${geo?.village || '-'}
                            </div>
                        `;

                        const linkBtn = document.createElement('button');
                        linkBtn.className = 'btn btn-sm btn-primary w-100 mt-1';
                        linkBtn.innerText = 'Tambah Simulasi Rambu';
                        linkBtn.onclick = () => {
                             openAddModalRef.current?.({ lat, lng, geo });
                             popup.remove(); // Close popup
                        };
                        
                        if (canAdd) {
                            contentDiv.appendChild(linkBtn);
                        } else {
                            const hint = document.createElement('small');
                            hint.className = 'text-muted d-block mt-1';
                            hint.style.fontStyle = 'italic';
                            hint.innerText = '*Zoom in max untuk menambah rambu';
                            contentDiv.appendChild(hint);
                        }
                    }

                    popup.setDOMContent(contentDiv);
                    
                    if(!popup.isOpen()) popup.addTo(map);

                } catch (error) {
                    console.error("Geo error", error);
                    popup.setHTML('<div class="p-2 text-danger">Gagal mengambil data wilayah</div>');
                }
            });
        }

        return () => {
             // Cleanup
        };
    }, [getGeografis]); // Run once on mount


    // Handle Escape Key to cancel simulation
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                if (markerRef.current) {
                    markerRef.current.remove();
                    markerRef.current = null;
                }
                if (popupRef.current) {
                    popupRef.current.remove();
                    popupRef.current = null;
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    // Open Modal Logic
    const [pendingLocation, setPendingLocation] = useState(null);
    const [locationError, setLocationError] = useState(null);
    const lastGeocodedAddCoords = useRef({ lat: '', lng: '' });

    const openAddModal = ({ lat, lng, geo }) => {
        setLocationError(null);
        setAddForm(prev => ({
            ...prev,
            lat: lat.toFixed(6),
            lng: lng.toFixed(6),
            isSimulation: 1, 
            model_id: '',
            customLeafCount: 4,
            prov_id: '', city_id: '', district_id: '', subdistrict_id: '' 
        }));
        setAddFiles([]);
        setLeaves([{ categoryId: '', disasterTypeId: '' }]);
        
        if (geo) {
            const matchedProv = provOptions.find(opt => opt.label.toLowerCase() === geo.province.toLowerCase());
            if (matchedProv) {
                setAddForm(prev => ({ ...prev, prov_id: matchedProv.value }));
                setPendingLocation({
                    city: geo.city,
                    district: geo.district,
                    subdistrict: geo.village
                });
                lastGeocodedAddCoords.current = { lat: lat.toFixed(6), lng: lng.toFixed(6) };
            } else {
                setPendingLocation(null);
                lastGeocodedAddCoords.current = { lat: '', lng: '' };
            }
        } else {
            setPendingLocation(null);
            lastGeocodedAddCoords.current = { lat: '', lng: '' };
        }
        
        setIsAddModalOpen(true);
    };

    const openAddModalRef = useRef(openAddModal);
    openAddModalRef.current = openAddModal;

    // Dynamic Add Leaf syncing when Model changes
    useEffect(() => {
        if (!modelOptions || modelOptions.length === 0) return;
        const selectedModel = modelOptions.find(opt => String(opt.value) === String(addForm.model_id));
        const modelName = selectedModel ? selectedModel.label : '';
        
        let count = 1;
        if (modelName.toLowerCase().includes("daun 2")) count = 2;
        else if (modelName.toLowerCase().includes("daun 3")) count = 3;
        else if (modelName.toLowerCase().includes("daun > 3")) count = addForm.customLeafCount || 4;
        
        setLeaves(prev => {
            const newLeaves = [];
            for (let i = 0; i < count; i++) {
                newLeaves.push(prev[i] || { categoryId: '', disasterTypeId: '' });
            }
            return newLeaves;
        });
    }, [addForm.model_id, addForm.customLeafCount, modelOptions]);

    // Auto-fill Location Effect when coordinates change manually in the form
    useEffect(() => {
        const { lat, lng } = addForm;
        if (lat && lng && !pendingLocation && (lastGeocodedAddCoords.current.lat !== lat || lastGeocodedAddCoords.current.lng !== lng)) {
            const timer = setTimeout(async () => {
                try {
                    setLocationError(null);
                    lastGeocodedAddCoords.current = { lat, lng };
                    const result = await getGeografis(lat, lng);
                    console.log("Geografis Result:", result);
                    if (result) {
                        const provName = result.province;
                        const cityName = result.city; 
                        const districtName = result.district;
                        const subdistrictName = result.village;

                        const matchedProv = provOptions.find(opt => opt.label.toLowerCase() === provName.toLowerCase());
                        
                        if (matchedProv) {
                            setAddForm(prev => ({ ...prev, prov_id: matchedProv.value }));
                            setPendingLocation({ 
                                city: cityName, 
                                district: districtName, 
                                subdistrict: subdistrictName 
                            });
                        } else {
                            setLocationError(`Provinsi "${provName}" tidak ditemukan di database.`);
                        }
                    }
                } catch (e) {
                    console.error("Geografis error", e);
                }
            }, 1000);
            return () => clearTimeout(timer);
        }
    }, [addForm.lat, addForm.lng, getGeografis, provOptions]);

    // Pending Location Processor: City
    useEffect(() => {
        if (pendingLocation?.city && cityOptions.length > 0) {
            const matchedCity = cityOptions.find(opt => opt.label.toLowerCase() === pendingLocation.city.toLowerCase());
            if (matchedCity) {
                setAddForm(prev => ({ ...prev, city_id: matchedCity.value }));
                setPendingLocation(prev => ({ ...prev, city: null })); // Mark handled
            } else {
                 setLocationError(`Kota/Kabupaten "${pendingLocation.city}" tidak ditemukan di database.`);
                 setPendingLocation(null); // Stop chain
            }
        }
    }, [cityOptions, pendingLocation]);

    // Pending Location Processor: District
    useEffect(() => {
        if (pendingLocation?.district && !pendingLocation.city && districtOptions.length > 0) {
             const matchedDistrict = districtOptions.find(opt => opt.label.toLowerCase() === pendingLocation.district.toLowerCase());
             if (matchedDistrict) {
                 setAddForm(prev => ({ ...prev, district_id: matchedDistrict.value }));
                 setPendingLocation(prev => ({ ...prev, district: null }));
             } else {
                 setLocationError(`Kecamatan "${pendingLocation.district}" tidak ditemukan di database.`);
                 setPendingLocation(null);
             }
        }
    }, [districtOptions, pendingLocation]);

    // Pending Location Processor: Subdistrict
    useEffect(() => {
        if (pendingLocation?.subdistrict && !pendingLocation.district && subdistrictOptions.length > 0) {
            const matchedSub = subdistrictOptions.find(opt => opt.label.toLowerCase() === pendingLocation.subdistrict.toLowerCase());
             if (matchedSub) {
                 setAddForm(prev => ({ ...prev, subdistrict_id: matchedSub.value }));
                 setPendingLocation(null); // Done!
             } else {
                 setLocationError(`Kelurahan "${pendingLocation.subdistrict}" tidak ditemukan di database.`);
                 setPendingLocation(null);
             }
        }
    }, [subdistrictOptions, pendingLocation]);


    // Form Handlers
    const handleAddChange = (e) => {
        const { name, value } = e.target;
        if (['prov_id', 'city_id', 'district_id', 'subdistrict_id'].includes(name)) {
            setLocationError(null);
        }
        setAddForm(prev => ({
            ...prev,
            [name]: value,
            ...(name === 'prov_id' && { city_id: '', district_id: '', subdistrict_id: '' }),
            ...(name === 'city_id' && { district_id: '', subdistrict_id: '' }),
            ...(name === 'district_id' && { subdistrict_id: '' }),
        }));
    };

    const handleFileChange = (e) => {
        const files = Array.from(e.target.files);
        if (addFiles.length + files.length > 4) {
            alert("Maksimal 4 gambar.");
            return;
        }
        const newFiles = files.map(file => ({ file, preview: URL.createObjectURL(file) }));
        setAddFiles(prev => [...prev, ...newFiles]);
    };

    const removeFile = (index) => {
        setAddFiles(prev => {
            const newFiles = [...prev];
            URL.revokeObjectURL(newFiles[index].preview); 
            newFiles.splice(index, 1);
            return newFiles;
        });
    };

    const handleAddSubmit = async () => {
        if (!addFiles.length) return alert("Minimal 1 gambar wajib.");
        if (!addForm.lat || !addForm.lng) return alert("Lokasi wajib.");

        // Validation: Make sure each leaf is filled out
        for (let i = 0; i < leaves.length; i++) {
            const leaf = leaves[i];
            if (!leaf.categoryId) {
                alert(`Kategori Rambu untuk Daun #${i + 1} wajib dipilih.`);
                return;
            }
            if (!leaf.disasterTypeId) {
                alert(`Jenis Bencana untuk Daun #${i + 1} wajib dipilih.`);
                return;
            }
        }

        setIsSubmitting(true);
        try {
            const formData = new FormData();
            
            // Append all basic form fields except categoryId, disasterTypeId, description
            Object.keys(addForm).forEach(key => {
                if (key !== 'categoryId' && key !== 'disasterTypeId' && key !== 'description' && addForm[key] !== undefined && addForm[key] !== null) {
                    formData.append(key, addForm[key]);
                }
            });

            // Primary Leaf goes directly to standard columns
            formData.append('categoryId', leaves[0].categoryId);
            formData.append('disasterTypeId', leaves[0].disasterTypeId);

            // Extra Leaves (Daun 2, 3, etc.) serialized into JSON inside description
            let descriptionVal = addForm.description || '';
            if (leaves.length > 1) {
                const extraLeaves = leaves.slice(1).map(leaf => ({
                    categoryId: Number(leaf.categoryId),
                    disasterTypeId: Number(leaf.disasterTypeId)
                }));
                descriptionVal = JSON.stringify({
                    text: addForm.description || '',
                    extraLeaves: extraLeaves
                });
            }
            formData.append('description', descriptionVal);
            formData.append('status', 'simulation');
            
            // Files
            if (addFiles[0]) formData.append('photo_gps', addFiles[0].file);
            addFiles.slice(1).forEach((f, i) => formData.append(`photo_additional_${i+1}`, f.file));

            await createRambu(formData);
            
            setIsAddModalOpen(false);
            setAddForm(prev => ({ 
                ...prev, 
                categoryId: '', 
                description: '', 
                model_id: '', 
                cost_id: '',
                customLeafCount: 4
            }));
            setLeaves([{ categoryId: '', disasterTypeId: '' }]);
            toast.success("Simulasi Rambu berhasil ditambahkan!");
            
            // Remove temp marker
            if (markerRef.current) markerRef.current.remove();
            if (popupRef.current) popupRef.current.remove();

            refreshRambu(); // Refresh map using new method
        } catch (e) {
            console.error(e);
            toast.error("Gagal menambahkan simulasi.");
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="page-content">
            <div style={{ position: "fixed", inset: 0, width: "100vw", height: "100vh", overflow: "hidden", background: "#fff" }}>
            <div ref={mapContainerRef} style={{ position: "fixed", inset: 0, zIndex: 0 }} />
            
                 <h4>Peta Simulasi Rambu</h4>
                 {/* <div className="alert alert-info">
                    <i className="mdi mdi-information me-1"></i>
                    <b>Klik Kiri</b> pada peta untuk menambahkan simulasi titik rambu baru.
                 </div> */}

                 {/* <div 
                    ref={mapContainerRef} 
                    style={{ width: '100%', height: '75vh', borderRadius: '8px', border: '1px solid #ddd' }} 
                 /> */}

                 {/* ADD MODAL */}
                 <Modal isOpen={isAddModalOpen} toggle={() => setIsAddModalOpen(!isAddModalOpen)} size="lg">
                    <ModalHeader toggle={() => setIsAddModalOpen(!isAddModalOpen)}>Tambah Simulasi Rambu</ModalHeader>
                    <ModalBody>
                        <form>
                            {/* STEP 1: Pilih Model Rambu (AT THE VERY TOP) */}
                            <div className="bg-light border rounded-3 p-3 mb-4 shadow-sm">
                                <h6 className="text-dark fw-bold mb-2 d-flex align-items-center gap-2">
                                    <span className="badge bg-primary text-white rounded-pill px-2 py-1" style={{ fontSize: '10px' }}>LANGKAH 1</span>
                                    <span>Pilih Model Rambu Terlebih Dahulu</span>
                                </h6>
                                <Row>
                                    <Col md={12}>
                                        <Label className="fw-semibold text-secondary mb-1">Model Rambu <span className="text-danger">*</span></Label>
                                        <Input 
                                            type="select" 
                                            name="model_id" 
                                            value={addForm.model_id} 
                                            onChange={handleAddChange}
                                            className="form-control border-primary border-opacity-25"
                                            style={{ fontSize: '13px', fontWeight: '500' }}
                                        >
                                            <option value="">-- Pilih Model Rambu --</option>
                                            {modelOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                        </Input>
                                    </Col>
                                    {(() => {
                                        const sel = modelOptions.find(o => String(o.value) === String(addForm.model_id));
                                        if (sel?.label?.toLowerCase()?.includes("daun > 3")) {
                                            return (
                                                <Col md={12} className="mt-3">
                                                    <Label className="fw-semibold text-secondary mb-1">{"Tentukan Jumlah Daun Rambu (> 3)"} <span className="text-danger">*</span></Label>
                                                    <Input 
                                                        type="select" 
                                                        name="customLeafCount" 
                                                        value={addForm.customLeafCount || 4} 
                                                        onChange={(e) => setAddForm(prev => ({ ...prev, customLeafCount: parseInt(e.target.value) }))}
                                                        className="form-select form-select-sm"
                                                    >
                                                        <option value={4}>4 Daun</option>
                                                        <option value={5}>5 Daun</option>
                                                        <option value={6}>6 Daun</option>
                                                        <option value={7}>7 Daun</option>
                                                        <option value={8}>8 Daun</option>
                                                    </Input>
                                                </Col>
                                            );
                                        }
                                    })()}
                                </Row>
                            </div>

                            {/* Prompt if model not chosen */}
                            {!addForm.model_id ? (
                                <div className="text-center py-5 border rounded-3 bg-light mb-3" style={{ borderStyle: 'dashed', borderWidth: '2px', borderColor: '#ccc' }}>
                                    <div className="avatar-md mx-auto mb-3" style={{ width: '48px', height: '48px', lineHeight: '48px' }}>
                                        <span className="avatar-title rounded-circle bg-primary bg-opacity-10 text-primary fs-3 d-flex align-items-center justify-content-center">
                                            <i className="mdi mdi-sign-direction animate-bounce"></i>
                                        </span>
                                    </div>
                                    <h5 className="text-dark fw-bold" style={{ fontSize: '14px' }}>Menunggu Pilihan Model Rambu</h5>
                                    <p className="text-muted small mx-auto mb-0" style={{ maxWidth: '400px', fontSize: '11px' }}>
                                        Silakan pilih Model Rambu di atas terlebih dahulu. Pilihan model akan menentukan berapa jumlah daun rambu yang perlu Anda konfigurasikan.
                                    </p>
                                </div>
                            ) : (
                                <>
                                    {/* STEP 2: Konfigurasi Daun Rambu */}
                                    <h6 className="mb-3 text-muted">Konfigurasi Daun Rambu</h6>
                                    {leaves.length === 1 ? (
                                        // Single Leaf Model: Ordinary layout
                                        <Row>
                                            <Col md={6} className="mb-3">
                                                <Label>Kategori Rambu <span className="text-danger">*</span></Label>
                                                <Input 
                                                    type="select" 
                                                    value={leaves[0].categoryId} 
                                                    onChange={(e) => updateLeaf(0, { categoryId: e.target.value })}
                                                >
                                                    <option value="">Pilih Kategori</option>
                                                    {categoryOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                                </Input>
                                            </Col>
                                            <Col md={6} className="mb-3">
                                                <Label>Jenis Bencana <span className="text-danger">*</span></Label>
                                                <Input 
                                                    type="select" 
                                                    value={leaves[0].disasterTypeId} 
                                                    onChange={(e) => updateLeaf(0, { disasterTypeId: e.target.value })}
                                                >
                                                    <option value="">Pilih Jenis Bencana</option>
                                                    {disasterTypeOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                                </Input>
                                            </Col>
                                        </Row>
                                    ) : (
                                        // Multi-Leaf Model: Beautiful card stack layout
                                        <div className="mb-3">
                                            {leaves.map((leaf, index) => (
                                                <div key={index} className="border rounded-3 p-3 mb-3 shadow-none" style={{ backgroundColor: '#fafbfc' }}>
                                                    <h6 className="text-primary d-flex align-items-center gap-2 mb-3">
                                                        <span className="badge bg-primary text-white rounded-pill px-2 py-1" style={{ fontSize: '10px' }}>Daun {index + 1}</span>
                                                        <span className="fw-semibold" style={{ fontSize: '12px' }}>Konfigurasi Daun Rambu #{index + 1}</span>
                                                    </h6>
                                                    <Row>
                                                        <Col md={6} className="mb-2">
                                                            <Label className="small text-secondary mb-1" style={{ fontSize: '11px' }}>Kategori Rambu (Daun {index + 1}) <span className="text-danger">*</span></Label>
                                                            <Input 
                                                                type="select" 
                                                                value={leaf.categoryId} 
                                                                onChange={(e) => updateLeaf(index, { categoryId: e.target.value })}
                                                                className="form-select-sm"
                                                                style={{ fontSize: '11px' }}
                                                            >
                                                                <option value="">Pilih Kategori</option>
                                                                {categoryOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                                            </Input>
                                                        </Col>
                                                        <Col md={6} className="mb-2">
                                                            <Label className="small text-secondary mb-1" style={{ fontSize: '11px' }}>Jenis Bencana (Daun {index + 1}) <span className="text-danger">*</span></Label>
                                                            <Input 
                                                                type="select" 
                                                                value={leaf.disasterTypeId} 
                                                                onChange={(e) => updateLeaf(index, { disasterTypeId: e.target.value })}
                                                                className="form-select-sm"
                                                                style={{ fontSize: '11px' }}
                                                            >
                                                                <option value="">Pilih Jenis Bencana</option>
                                                                {disasterTypeOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                                            </Input>
                                                        </Col>
                                                    </Row>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    {/* STEP 3: Informasi Spasial & Deskripsi */}
                                    <h6 className="mb-3 text-muted mt-4">Informasi Spasial & Deskripsi</h6>
                                    <Row>
                                        <Col md={12} className="mb-3">
                                            <Label>Deskripsi / Alamat</Label>
                                            <Input type="textarea" name="description" rows="2" value={addForm.description} onChange={handleAddChange} placeholder="Masukkan alamat atau deskripsi rambu..." />
                                        </Col>
                                        <Col md={6} className="mb-3">
                                            <Label>Latitude <span className="text-danger">*</span></Label>
                                            <Input type="number" name="lat" value={addForm.lat} onChange={handleAddChange} placeholder="-6.2000" />
                                        </Col>
                                        <Col md={6} className="mb-3">
                                             <Label>Longitude <span className="text-danger">*</span></Label>
                                             <Input type="number" name="lng" value={addForm.lng} onChange={handleAddChange} placeholder="106.8166" />
                                         </Col>
                                    </Row>
                                    
                                    <h6 className="mb-3 text-muted mt-2">Wilayah Administratif</h6>
                                    {locationError && (
                                        <div className="alert alert-warning d-flex align-items-center gap-2 mb-3 py-2 px-3 shadow-sm border-warning border-opacity-25" style={{ backgroundColor: '#fffbeb', color: '#854d0e', borderRadius: '6px' }}>
                                            <i className="mdi mdi-alert-circle text-warning fs-4 flex-shrink-0"></i>
                                            <div style={{ fontSize: '12px', lineHeight: '1.4' }}>
                                                <strong className="d-block text-warning mb-1">⚠️ Sinkronisasi Wilayah Otomatis Terkendala</strong>
                                                {locationError} Anda dapat memilih data wilayah secara manual di bawah ini.
                                            </div>
                                        </div>
                                    )}
                                    <Row>
                                        <Col md={6} className="mb-3">
                                            <Label>Provinsi</Label>
                                            <Input type="select" name="prov_id" value={addForm.prov_id} onChange={handleAddChange}>
                                                <option value="">Pilih Provinsi</option>
                                                {provOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                            </Input>
                                        </Col>
                                        <Col md={6} className="mb-3">
                                            <Label>Kota/Kabupaten</Label>
                                            <Input type="select" name="city_id" value={addForm.city_id} onChange={handleAddChange} disabled={!addForm.prov_id}>
                                                <option value="">Pilih Kota/Kabupaten</option>
                                                {cityOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                            </Input>
                                        </Col>
                                        <Col md={6} className="mb-3">
                                            <Label>Kecamatan</Label>
                                            <Input type="select" name="district_id" value={addForm.district_id} onChange={handleAddChange} disabled={!addForm.city_id}>
                                                <option value="">Pilih Kecamatan</option>
                                                {districtOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                            </Input>
                                        </Col>
                                        <Col md={6} className="mb-3">
                                            <Label>Kelurahan</Label>
                                            <Input type="select" name="subdistrict_id" value={addForm.subdistrict_id} onChange={handleAddChange} disabled={!addForm.district_id}>
                                                <option value="">Pilih Kelurahan</option>
                                                {subdistrictOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                            </Input>
                                        </Col>
                                    </Row>
 
                                    <h6 className="mb-3 text-muted mt-2">Detail Aset</h6>
                                    <Row>
                                        <Col md={6} className="mb-3">
                                            <Label>Sumber Dana</Label>
                                            <Input type="select" name="cost_id" value={addForm.cost_id} onChange={handleAddChange}>
                                                <option value="">Pilih Sumber Dana</option>
                                                {costSourceOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                            </Input>
                                        </Col>
                                        <Col md={6} className="mb-3">
                                            <Label>Tahun Anggaran</Label>
                                            <Input type="select" name="year" value={addForm.year} onChange={handleAddChange}>
                                                {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
                                            </Input>
                                        </Col>
                                    </Row>
 
                                    <h6 className="mb-3 text-muted mt-2">Foto Dokumentasi (Min 1, Max 4)</h6>
                                    <div className="mb-3">
                                        <Input type="file" accept="image/png, image/jpeg" multiple onChange={handleFileChange} disabled={addFiles.length >= 4} />
                                        <small className="text-muted d-block mt-1">Format JPG/PNG. Gambar pertama akan menjadi foto GPS.</small>
                                    </div>
                                    <div className="d-flex gap-2 flex-wrap">
                                        {addFiles.map((f, i) => (
                                            <div key={i} className="position-relative border rounded p-1" style={{ width: '100px', height: '100px' }}>
                                                <img src={f.preview} alt="preview" className="w-100 h-100 object-fit-cover rounded" />
                                                <button 
                                                    type="button" 
                                                    className="btn btn-danger btn-sm p-0 position-absolute top-0 end-0 rounded-circle d-flex align-items-center justify-content-center"
                                                    style={{ width: '20px', height: '20px', transform: 'translate(30%, -30%)' }}
                                                    onClick={() => removeFile(i)}
                                                >
                                                    &times;
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </>
                            )}
                        </form>
                     </ModalBody>
                     <ModalFooter>
                        <Button color="secondary" onClick={() => setIsAddModalOpen(false)} disabled={isSubmitting}>Batal</Button>
                        <Button color="primary" onClick={handleAddSubmit} disabled={isSubmitting}>
                            {isSubmitting ? <><Spinner size="sm" className="me-1"/> Menyimpan...</> : 'Simpan'}
                        </Button>
                     </ModalFooter>
                 </Modal>
            </div>
        </div>
    );
};

export default Simulation;
