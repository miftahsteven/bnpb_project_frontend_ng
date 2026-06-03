import React, { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import 'maplibre-gl/dist/maplibre-gl.css';
import { useDispatch } from 'react-redux';
import { CHANGE_LAYOUT_WIDTH, SHOW_RIGHT_SIDEBAR } from '../../store/layout/actionTypes';
import { layoutWidthTypes } from '../../constants/layout';
import { apiUrl } from '../../lib/env';
import { useProvinceGeom } from '../../hooks/useProvinceGeom';
import useProvinse from '../../hooks/useProvinse';
import { useOptions, useCategories, useDisasterTypes, useModels, useCostSources, useSatuanKerja } from '../../hooks/useOptions';
import { set } from "lodash";
import useRambu from '../../hooks/useRambu';
import { Modal, ModalHeader, ModalBody, Spinner } from 'reactstrap';
const MAPTILER_KEY = import.meta.env.VITE_APP_API_MAPTILER;
const styleUrl = `https://api.maptiler.com/maps/streets-v4/style.json?key=${MAPTILER_KEY}`;
const fallbackStyle = "https://demotiles.maplibre.org/style.json";

const FilterIcon = ({ size = 18, color = "#334155" }) => (
    <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
    >
        <polygon points="3 4 21 4 14 12.46 14 19 10 21 10 12.46 3 4" />
    </svg>
);

function showImageFromBackend(imagePath) {
    if (!imagePath) return null;
    if (imagePath.includes('/public')) return imagePath;
    const base = import.meta.env.VITE_APP_IMAGE_URL || 'http://localhost:8044/public/';
    const cleanedBase = base.endsWith('/') ? base : `${base}/`;
    const cleanedPath = imagePath.startsWith('/') ? imagePath.substring(1) : imagePath;
    return `${cleanedBase}${cleanedPath}`;
}

function parseDescription(desc) {
    if (!desc) return { text: '', extraLeaves: [] };
    const str = String(desc).trim();
    if (str.startsWith('{') && str.endsWith('}')) {
        try {
            const parsed = JSON.parse(str);
            if (parsed && Array.isArray(parsed.extraLeaves)) {
                return { text: parsed.text || '', extraLeaves: parsed.extraLeaves };
            }
        } catch (e) {
            // Fallback
        }
    }
    return { text: str, extraLeaves: [] };
}

export default function FullMap() {
    const dispatch = useDispatch();
    const mapRef = useRef(null);
    const mapContainerRef = useRef(null);

    const [mapStyle, setMapStyle] = useState(styleUrl);
    const [selectedProv, setSelectedProv] = useState(null); // number | null
    const { data: provGeom } = useProvinceGeom(selectedProv || undefined, selectedProv || 0);
    const [categoryId, setCategoryId] = useState(null);
    const [modelId, setModelId] = useState(null);
    const [costSourceId, setCostSourceId] = useState(null);
    const [disasterTypeId, setDisasterTypeId] = useState(null);
    const [satkerId, setSatkerId] = useState(null);
    const [status, setStatus] = useState(null); // 'draft' | 'published' | 'rusak' | 'hilang' | null
    const [filteredCount, setFilteredCount] = useState(0);
    const [totalCount, setTotalCount] = useState(0);
    const [isFiltered, setIsFiltered] = useState(false);

    // Detail Modal states
    const [detailModalOpen, setDetailModalOpen] = useState(false);
    const [detailData, setDetailData] = useState(null);
    const [loadingDetail, setLoadingDetail] = useState(false);
    const { detailRambu } = useRambu();
    const [copied, setCopied] = useState(false);

    const handleCopyCoords = (lat, lng) => {
        if (!lat || !lng) return;
        navigator.clipboard.writeText(`${lat}, ${lng}`);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    //untuk filter
    const [filterOpen, setFilterOpen] = useState(false);
    //const { options: provOptions, loading: provLoading, error: provError } = useProvinse();
    //end of filter
    const [provId, setProvId] = useState(null);
    const [cityId, setCityId] = useState(null);
    const [districtId, setDistrictId] = useState(null);
    const [subdistrictId, setSubdistrictId] = useState(null);
    const { options: categoryOptions, loading: catLoading, error: catError } = useCategories();
    const { options: modelOptions, loading: modelLoading, error: modelError } = useModels();
    const { options: costOptions, loading: costLoading, error: costError } = useCostSources();
    const { options: disasterOptions, loading: disLoading, error: disError } = useDisasterTypes();
    const { options: satkerOptions, loading: satLoading, error: satError } = useSatuanKerja();

    //simulation purpose
    const simPopupRef = useRef(null);
    const [simPoint, setSimPoint] = useState(null);        // { lat, lng } | null
    const [simOpen, setSimOpen] = useState(false);         // form simulasi terbuka?
    const [simGeo, setSimGeo] = useState(null);            // hasil fetchGeografis
    const [simLoading, setSimLoading] = useState(false);   // loading geografis
    const [simErr, setSimErr] = useState(null);            // error geografis
    const [simScreen, setSimScreen] = useState(null);
    const SIM_MIN_ZOOM = 18;
    const FORM_WIDTH = 520;
    const simReqRef = useRef({ id: 0, abort: null }); // track fetch terbaru
    // state untuk mapping otomatis dan warning mismatch
    const [simProvId, setSimProvId] = useState(null);
    const [simCityId, setSimCityId] = useState(null);
    const [simDistrictId, setSimDistrictId] = useState(null);
    const [simSubdistrictId, setSimSubdistrictId] = useState(null);
    const [simMismatch, setSimMismatch] = useState({ prov: null, city: null, dist: null, subdist: null });
    const [simDesc, setSimDesc] = useState('');

    const { provOptions, cityOptions, districtOptions, subdistrictOptions, loading: locLoading, error: locError } =
        useOptions({ provId, cityId, districtId });

    const findIdByLabel = (options, label) => {
        if (!options || !label) return null;
        const norm = label.toLowerCase();
        const found = options.find(o => o.label.toLowerCase() === norm);
        return found ? found.value : null;
    };


    // Tutup right sidebar dan paksa layout FLUID
    useEffect(() => {
        dispatch({ type: SHOW_RIGHT_SIDEBAR, payload: false });
        dispatch({ type: CHANGE_LAYOUT_WIDTH, payload: layoutWidthTypes.FLUID });
    }, [dispatch]);

    // Tentukan style (fallback jika primary gagal)
    useEffect(() => {
        let abortController = new AbortController();
        (async () => {
            try {
                const res = await fetch(styleUrl, { signal: abortController.signal });
                if (!res.ok) throw new Error('Primary style unavailable');
                setMapStyle(styleUrl);
            } catch {
                setMapStyle(fallbackStyle);
            }
        })();
        return () => abortController.abort();
    }, []);

    useEffect(() => {
        window.openDetailRambu = async (id) => {
            setDetailModalOpen(true);
            setLoadingDetail(true);
            try {
                const res = await detailRambu(id);
                setDetailData(res);
            } catch (err) {
                console.error("Gagal load detail", err);
            } finally {
                setLoadingDetail(false);
            }
        };
        return () => {
            delete window.openDetailRambu;
        };
    }, [detailRambu]);

    // Init map sekali
    useEffect(() => {
        if (!mapContainerRef.current || !mapStyle) return;
        if (mapRef.current) return;

        const map = new maplibregl.Map({
            container: mapContainerRef.current,
            style: mapStyle,
            center: [118.0, -2.5],
            zoom: 4,
            attributionControl: true,
        });
        mapRef.current = map;

        const nav = new maplibregl.NavigationControl({ visualizePitch: false, showZoom: true, showCompass: false });
        map.addControl(nav, "top-right");
        map.addControl(new maplibregl.ScaleControl({ unit: "metric" }));

        map.once("load", async () => {
            // Tambah source & layer kosong untuk rambu
            const sourceId = "rambu-source";
            const layerId = "rambu-layer";
            map.addSource(sourceId, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
            map.addLayer({
                id: layerId,
                type: "circle",
                source: sourceId,
                filter: [
                    "all",
                    ["!=", ["get", "categoryId"], 3], // exclude kategori 3 (Titik Kumpul)
                    ["!=", ["get", "isSim"], true]    // exclude simulasi
                ],

                paint: {
                    // radius berdasarkan jumlah daun
                    "circle-radius": [
                        "case",
                        [">=", ["get", "leafCount"], 4], 8,
                        ["==", ["get", "leafCount"], 3], 7,
                        ["==", ["get", "leafCount"], 2], 6,
                        5
                    ],
                    // warna berdasarkan jumlah daun
                    "circle-color": [
                        "case",
                        [">=", ["get", "leafCount"], 4], "#e67e22", // orange untuk >3 daun
                        ["==", ["get", "leafCount"], 3], "#f1c40f", // kuning untuk 3 daun
                        ["==", ["get", "leafCount"], 2], "#2ecc71", // hijau untuk 2 daun
                        // fallback untuk 1 daun: gunakan warna status
                        ["match",
                            ["get", "status"],
                            "published", "#ac4bc1",     // biru muda/ungu
                            "rusak", "#f29d00",         // orange tua
                            "hilang", "#000000",        // hitam
                            "#e74c3c"                   // merah (default)
                        ]
                    ],
                    // outline warna: hilang = merah tua, selain itu putih
                    "circle-stroke-color": [
                        //berikan warna merah tua untuk status hilang dan rusak, dengan default outline warna orange
                        "case",
                        ["==", ["get", "status"], "hilang"],
                        "#7a1c1c", // merah tua
                        ["==", ["get", "status"], "rusak"],
                        "#7a1c1c", // coklat tua
                        "#ffffff"  // putih untuk lainnya
                    ],
                    // ketebalan outline: hilang lebih tebal
                    "circle-stroke-width": [
                        "case",
                        ["==", ["get", "status"], "hilang"],
                        3,
                        ["==", ["get", "status"], "rusak"],
                        2.5,
                        1
                    ],
                },
            });

            // 2) Tambah image SDF kotak untuk kategori 3
            const size = 40;
            const canvas = document.createElement("canvas");
            canvas.width = size; canvas.height = size;
            const ctx = canvas.getContext("2d");
            ctx.clearRect(0, 0, size, size);
            ctx.fillStyle = "#ffffff"; // isi putih agar bisa ditint via icon-color
            ctx.strokeStyle = "#000000"; // border hitam untuk halo
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.rect(8, 8, size - 16, size - 16);
            ctx.fill();
            ctx.stroke();
            map.addImage("rambu-square-sdf", ctx.getImageData(0, 0, size, size), { sdf: true });
            // 3) Symbol layer kotak: hanya untuk categoryId = 3 (warna & outline mengikuti status yang sama)
            map.addLayer({
                id: "rambu-square-layer",
                type: "symbol",
                source: sourceId,
                filter: [
                    "all",
                    ["==", ["get", "categoryId"], 3], // hanya kategori 3
                    ["!=", ["get", "isSim"], true]    // exclude simulasi
                ],
                layout: {
                    "icon-image": "rambu-square-sdf",
                    "icon-size": 0.35,         // sesuaikan ukuran kotak
                    "icon-allow-overlap": true
                },
                paint: {
                    // warna isi kotak mengikuti status
                    "icon-color": [
                        "match",
                        ["get", "status"],
                        "published", "#ac4bc1",
                        "rusak", "#f29d00",
                        "hilang", "#000000",
        /* default */ "#e74c3c"
                    ],
                    // outline mengikuti status: hilang & rusak merah tua, lainnya putih
                    "icon-halo-color": [
                        "case",
                        ["==", ["get", "status"], "hilang"], "#7a1c1c",
                        ["==", ["get", "status"], "rusak"], "#7a1c1c",
                        "#ffffff"
                    ],
                    "icon-halo-width": [
                        "case",
                        ["==", ["get", "status"], "hilang"], 3,
                        ["==", ["get", "status"], "rusak"], 2.5,
                        1
                    ],
                }
            });

            // 3.5) Tambah image SDF segitiga untuk simulasi
            const tSize = 40;
            const tCanvas = document.createElement("canvas");
            tCanvas.width = tSize; tCanvas.height = tSize;
            const tCtx = tCanvas.getContext("2d");
            tCtx.clearRect(0, 0, tSize, tSize);
            tCtx.fillStyle = "#ffffff";
            tCtx.strokeStyle = "#000000";
            tCtx.lineWidth = 2;
            tCtx.beginPath();
            tCtx.moveTo(tSize / 2, 4);
            tCtx.lineTo(tSize - 4, tSize - 8);
            tCtx.lineTo(4, tSize - 8);
            tCtx.closePath();
            tCtx.fill();
            tCtx.stroke();
            map.addImage("rambu-triangle-sdf", tCtx.getImageData(0, 0, tSize, tSize), { sdf: true });

            map.addLayer({
                id: "rambu-triangle-layer",
                type: "symbol",
                source: sourceId,
                filter: ["==", ["get", "isSim"], true],
                layout: {
                    "icon-image": "rambu-triangle-sdf",
                    "icon-size": 0.45,
                    "icon-allow-overlap": true
                },
                paint: {
                    "icon-color": "#8b5cf6", // Ungu untuk simulasi
                    "icon-halo-color": "#ffffff",
                    "icon-halo-width": 1.5
                }
            });

            // Ambil rambu dari backend (env-based)
            await refreshRambu();

            // Popup
            const popup = new maplibregl.Popup({ closeButton: true, closeOnClick: true });
            const layers = ["rambu-layer", "rambu-square-layer", "rambu-triangle-layer"];
            layers.forEach(layer => {
                map.on("click", layer, (e) => {
                    const feature = e.features?.[0];
                    if (!feature) return;
                    const { coordinates } = feature.geometry;
                    const { title, id } = feature.properties || {};
                    let desc = feature.properties?.description || "-";
                    // parse if json string
                    try {
                        const parsed = JSON.parse(desc);
                        if (parsed && parsed.text) desc = parsed.text;
                    } catch { }
                    const html =
                        `<div style="min-width:220px; font-family: 'Inter', sans-serif;">
                            <h4 style="margin: 0 0 10px 0; font-size: 15px; font-weight: 700; color: #0f172a; border-bottom: 2px solid #e2e8f0; padding-bottom: 8px;">
                                ${title || "Rambu Bencana"}
                            </h4>
                            <div style="font-size: 12px; color: #475569; display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px;">
                                <div style="display: flex; justify-content: space-between;">
                                    <span style="font-weight: 600;">ID:</span>
                                    <span style="color: #0f172a;">${id || "-"}</span>
                                </div>
                                <div style="display: flex; justify-content: space-between;">
                                    <span style="font-weight: 600;">Koord:</span>
                                    <span style="color: #0f172a;">${coordinates[1].toFixed(5)}, ${coordinates[0].toFixed(5)}</span>
                                </div>
                                <div style="margin-top: 4px;">
                                    <span style="font-weight: 600; display: block; margin-bottom: 2px;">Deskripsi:</span>
                                    <span style="color: #334155; line-height: 1.4; display: block; max-height: 60px; overflow-y: auto;">
                                        ${desc}
                                    </span>
                                </div>
                            </div>
                            <button onclick="window.openDetailRambu('${id}')" onmouseover="this.style.background='#0284c7'" onmouseout="this.style.background='#0ea5e9'" style="width: 100%; background: #0ea5e9; color: #fff; border: none; padding: 8px 12px; border-radius: 6px; font-size: 13px; font-weight: 600; cursor: pointer; transition: background 0.2s; box-shadow: 0 2px 4px rgba(14,165,233,0.3);">
                                Lihat Detail
                            </button>
                        </div>`;
                    popup.setLngLat(coordinates).setHTML(html).addTo(map);
                });
                map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
                map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
            });
        });

        async function refreshRambu() {
            try {
                // Gunakan endpoint dashboard (semua status) dengan Bearer token
                const url = apiUrl('rambu-all-dashboard');
                console.debug('[FullMap] fetch rambu =>', url);

                const authData = JSON.parse(localStorage.getItem('auth') || '{}');
                const token = authData?.token || '';

                const res = await fetch(url, {
                    headers: {
                        'cache-control': 'no-cache',
                        'x-api-key': import.meta.env.VITE_PUBLIC_API_KEY || '',
                        'Authorization': `Bearer ${token}`,
                    }
                });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const body = await res.json();
                console.debug('[FullMap] rambu resp:', body);

                const points = Array.isArray(body) ? body : (body?.data ?? []);
                const features = points
                    .map((p) => {
                        const lon = typeof p?.lon === 'number' ? p.lon : (typeof p?.lng === 'number' ? p.lng : null);
                        const lat = typeof p?.lat === 'number' ? p.lat : null;
                        if (lon == null || lat == null) return null;

                        const parsedDesc = parseDescription(p.description);
                        let leafCount = 1;
                        if (parsedDesc.extraLeaves && parsedDesc.extraLeaves.length > 0) {
                            leafCount = 1 + parsedDesc.extraLeaves.length;
                        } else {
                            const nameStr = (p.model?.name || p.name || "").toLowerCase();
                            if (nameStr.includes("daun 2")) leafCount = 2;
                            else if (nameStr.includes("daun 3")) leafCount = 3;
                            else if (nameStr.includes("daun > 3") || nameStr.includes("daun >3")) leafCount = 4;
                        }
                        
                        const isSim = p.status === 'simulation' || p.RambuProps?.[0]?.isSimulation === 1 || p.RambuProps?.[0]?.isSimulation === true || p.isSimulation === 1 || p.isSimulation === true;

                        return {
                            type: "Feature",
                            geometry: { type: "Point", coordinates: [lon, lat] },
                            properties: { id: p.id ?? `${lon},${lat}`, title: p.name ?? "Rambu", leafCount, isSim, ...p },
                        };
                    })
                    .filter(Boolean);

                const src = map.getSource("rambu-source");
                if (src) src.setData({ type: "FeatureCollection", features });

                if (features.length > 0) {
                    const bounds = new maplibregl.LngLatBounds();
                    features.forEach((f) => bounds.extend(f.geometry.coordinates));
                    map.fitBounds(bounds, { padding: 40, duration: 800 });
                } else {
                    console.warn('[FullMap] rambu kosong atau tidak ada koordinat valid');
                }
            } catch (e) {
                console.error("Failed load rambu:", e);
            }
        }

        return () => {
            mapRef.current?.remove();
            mapRef.current = null;
        };
    }, [mapStyle]);


    // Saat membuka form, tetapkan select prov/kota/kec/kel secara otomatis dari simGeo
    useEffect(() => {
        if (!simOpen || !simGeo) return;
        // reset mismatch
        setSimMismatch({ prov: null, city: null, dist: null, subdist: null });

        // 1) map Provinsi
        const provIdAuto = findIdByLabel(provOptions, simGeo.province);
        setSimProvId(provIdAuto);
        if (!provIdAuto && simGeo.province) {
            setSimMismatch(m => ({ ...m, prov: `Provinsi "${simGeo.province}" tidak ditemukan/berbeda dengan data database.` }));
        }

        // 2) map Kota/Kab (bergantung provIdAuto). Jika options kota disediakan sudah terfilter by provId, cocokkan nama.
        const cityIdAuto = findIdByLabel(cityOptions, simGeo.city);
        setSimCityId(cityIdAuto);
        if (!cityIdAuto && simGeo.city) {
            setSimMismatch(m => ({ ...m, city: `Kota/Kab "${simGeo.city}" tidak ditemukan/berbeda dengan data database.` }));
        }

        // 3) map Kecamatan
        const distIdAuto = findIdByLabel(districtOptions, simGeo.district);
        setSimDistrictId(distIdAuto);
        if (!distIdAuto && simGeo.district) {
            setSimMismatch(m => ({ ...m, dist: `Kecamatan "${simGeo.district}" tidak ditemukan/berbeda dengan data database.` }));
        }

        // 4) map Kelurahan/Desa
        const subName = simGeo.village ?? simGeo.subdistrict ?? null;
        const subIdAuto = findIdByLabel(subdistrictOptions, subName);
        setSimSubdistrictId(subIdAuto);
        if (!subIdAuto && subName) {
            setSimMismatch(m => ({ ...m, subdist: `Kelurahan/Desa "${subName}" tidak ditemukan/berbeda dengan data database.` }));
        }
    }, [simOpen, simGeo, provOptions, cityOptions, districtOptions, subdistrictOptions]);


    // Render province geojson saat filter dipilih
    useEffect(() => {
        const map = mapRef.current;
        if (!map || !map?.isStyleLoaded?.()) return;

        const provSourceId = "prov-geom";
        const provFillId = "prov-fill";
        const provLineId = "prov-outline";

        if (map.getLayer(provFillId)) map.removeLayer(provFillId);
        if (map.getLayer(provLineId)) map.removeLayer(provLineId);
        if (map.getSource(provSourceId)) map.removeSource(provSourceId);

        if (!provGeom) return;

        try {
            map.addSource(provSourceId, { type: "geojson", data: provGeom });
            map.addLayer({
                id: provFillId,
                type: "fill",
                source: provSourceId,
                paint: { "fill-color": "#2563eb", "fill-opacity": 0.15 },
            });
            map.addLayer({
                id: provLineId,
                type: "line",
                source: provSourceId,
                paint: { "line-color": "#2563eb", "line-width": 2 },
            });

            // FitBounds ke geom provinsi dengan batas zoom agar tidak terlalu dekat
            const b = new maplibregl.LngLatBounds();
            const walk = (geom) => {
                const type = geom?.type;
                const coords = geom?.coordinates;
                if (!type || !coords) return;
                const add = (c) => b.extend(c);
                if (type === 'Polygon') {
                    coords.forEach((ring) => ring.forEach(add));
                } else if (type === 'MultiPolygon') {
                    coords.forEach((poly) => poly.forEach((ring) => ring.forEach(add)));
                }
            };
            const gj = provGeom?.type === 'FeatureCollection' ? provGeom : { type: 'FeatureCollection', features: [provGeom] };
            gj.features?.forEach((f) => walk(f.geometry));

            if (!b.isEmpty()) {
                map.fitBounds(b, {
                    padding: 80,    // tambah ruang
                    duration: 700,
                    maxZoom: 8      // turunkan agar lebih jauh
                });
            }
        } catch (e) {
            console.error("Failed render province geom:", e);
        }
    }, [provGeom]);

    const handleApplyFilter = async () => {
        // selectedProv hanya di-set saat provinsi dipilih (agar tidak memaksa geom provinsi ketika hanya kategori dipilih)
        setSelectedProv(provId || null);

        // Build params
        const params = new URLSearchParams();
        // lokasi
        if (provId != null) params.set('prov_id', String(provId));
        if (cityId != null) params.set('city_id', String(cityId));
        if (districtId != null) params.set('district_id', String(districtId));
        if (subdistrictId != null) params.set('subdistrict_id', String(subdistrictId));
        // referensi
        if (categoryId != null) params.set('categoryId', String(categoryId)); // coba key utama
        if (modelId != null) params.set('modelId', String(modelId));
        if (costSourceId != null) params.set('costsourceId', String(costSourceId));
        if (disasterTypeId != null) params.set('disasterTypeId', String(disasterTypeId));
        if (satkerId != null) params.set('satker_id', String(satkerId));
        if (status) params.set('status', status); // status filter

        setIsFiltered(params.toString().length > 0);

        // Gunakan endpoint dashboard dengan Bearer token
        const authData = JSON.parse(localStorage.getItem('auth') || '{}');
        const bearerToken = authData?.token || '';
        const dashboardHeaders = {
            'cache-control': 'no-cache',
            'x-api-key': import.meta.env.VITE_PUBLIC_API_KEY || '',
            'Authorization': `Bearer ${bearerToken}`,
        };

        let url = params.toString() ? apiUrl(`rambu-all-dashboard?${params}`) : apiUrl('rambu-all-dashboard');
        console.debug('[Filter] apply =>', { categoryId, provId, cityId, districtId, subdistrictId, url });

        // Fetch dengan fallback key kategori bila perlu
        let body;
        try {
            const res = await fetch(url, { headers: dashboardHeaders });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            body = await res.json();
        } catch (e) {
            console.error('[Filter] fetch error:', e);
            body = null;
        }

        // Jika hanya kategori dipilih dan hasil kosong, coba key alternatif "category"
        let points = Array.isArray(body) ? body : (body?.data ?? []);
        const onlyCategory =
            categoryId != null &&
            provId == null && cityId == null && districtId == null && subdistrictId == null;

        if (onlyCategory && (!points || points.length === 0)) {
            const alt = new URLSearchParams(params);
            alt.delete('category_id');
            alt.set('category', String(categoryId)); // fallback key
            const altUrl = apiUrl(`rambu-all-dashboard?${alt.toString()}`);
            console.debug('[Filter] retry with alt category key =>', altUrl);
            try {
                const res2 = await fetch(altUrl, { headers: dashboardHeaders });
                if (res2.ok) {
                    const b2 = await res2.json();
                    points = Array.isArray(b2) ? b2 : (b2?.data ?? []);
                    url = altUrl;
                }
            } catch (e2) {
                console.warn('[Filter] alt category fetch failed:', e2);
            }
        }

        const features = (Array.isArray(points) ? points : []).map((p) => {
            const lon = typeof p?.lon === 'number' ? p.lon : (typeof p?.lng === 'number' ? p.lng : null);
            const lat = typeof p?.lat === 'number' ? p.lat : null;
            if (lon == null || lat == null) return null;

            const parsedDesc = parseDescription(p.description);
            let leafCount = 1;
            if (parsedDesc.extraLeaves && parsedDesc.extraLeaves.length > 0) {
                leafCount = 1 + parsedDesc.extraLeaves.length;
            } else {
                const nameStr = (p.model?.name || p.name || "").toLowerCase();
                if (nameStr.includes("daun 2")) leafCount = 2;
                else if (nameStr.includes("daun 3")) leafCount = 3;
                else if (nameStr.includes("daun > 3") || nameStr.includes("daun >3")) leafCount = 4;
            }
            
            const isSim = p.status === 'simulation' || p.RambuProps?.[0]?.isSimulation === 1 || p.RambuProps?.[0]?.isSimulation === true || p.isSimulation === 1 || p.isSimulation === true;

            return {
                type: "Feature",
                geometry: { type: "Point", coordinates: [lon, lat] },
                properties: {
                    id: p.id ?? `${lon},${lat}`,
                    title: p.name ?? "Rambu",
                    categoryId: p.categoryId ?? p.category_id ?? null,
                    leafCount,
                    isSim,
                    ...p
                },
            };
        }).filter(Boolean);

        const map = mapRef.current;
        const src = map?.getSource("rambu-source");
        if (src) {
            src.setData({ type: "FeatureCollection", features });
            setTotalCount(features.length);
            setFilteredCount(features.length);
            setIsFiltered(false);
        }

        const hasRambu = features.length > 0;

        if (map?.getLayer("rambu-layer")) {
            map.setFilter("rambu-layer", [
                "all",
                ["!=", ["get", "categoryId"], 3],
                ["!=", ["get", "isSim"], true]
            ]);
        }
        if (map?.getLayer("rambu-square-layer")) {
            map.setFilter("rambu-square-layer", [
                "all",
                ["==", ["get", "categoryId"], 3],
                ["!=", ["get", "isSim"], true]
            ]);
        }
        if (map?.getLayer("rambu-triangle-layer")) {
            map.setFilter("rambu-triangle-layer", ["==", ["get", "isSim"], true]);
        }

        // Jika provinsi dipilih: selalu tampilkan geom provinsi (meski rambu kosong)
        if (provId) {
            let geom = provGeom;
            if (!geom) {
                try {
                    const gRes = await fetch(apiUrl(`locations/province-geojson?prov_id=${provId}`), { headers: { 'cache-control': 'no-cache', 'x-api-key': import.meta.env.VITE_PUBLIC_API_KEY || '', 'Authorization': `Bearer ${bearerToken}` } });
                    if (gRes.ok) {
                        const gText = await gRes.text();
                        try { geom = JSON.parse(gText); } catch { geom = null; }
                    }
                } catch { }
            }
            if (geom) {
                const provSourceId = "prov-geom";
                const provFillId = "prov-fill";
                const provLineId = "prov-outline";
                if (!map.getSource(provSourceId)) { map.addSource(provSourceId, { type: "geojson", data: geom }); }
                else { map.getSource(provSourceId).setData(geom); }
                if (!map.getLayer(provFillId)) {
                    map.addLayer({ id: provFillId, type: "fill", source: provSourceId, paint: { "fill-color": "#2563eb", "fill-opacity": 0.15 } });
                }
                if (!map.getLayer(provLineId)) {
                    map.addLayer({ id: provLineId, type: "line", source: provSourceId, paint: { "line-color": "#2563eb", "line-width": 2 } });
                }

                // Hitung bounds provinsi dan union dengan rambu jika ada
                const provBounds = new maplibregl.LngLatBounds();
                const walk = (g) => {
                    const type = g?.type, coords = g?.coordinates;
                    if (!type || !coords) return;
                    const add = (c) => provBounds.extend(c);
                    if (type === 'Polygon') coords.forEach((ring) => ring.forEach(add));
                    else if (type === 'MultiPolygon') coords.forEach((poly) => poly.forEach((ring) => ring.forEach(add)));
                };
                const gj = geom?.type === 'FeatureCollection' ? geom : { type: 'FeatureCollection', features: [geom] };
                gj.features?.forEach((f) => walk(f.geometry));

                if (!provBounds.isEmpty()) {
                    if (hasRambu) {
                        const rambuBounds = new maplibregl.LngLatBounds();
                        features.forEach((f) => rambuBounds.extend(f.geometry.coordinates));
                        provBounds.extend(rambuBounds.getNorthEast());
                        provBounds.extend(rambuBounds.getSouthWest());
                    }
                    map.fitBounds(provBounds, { padding: 80, duration: 800, maxZoom: 8 });
                    return; // jangan fit ke rambu lagi
                }
            }
        }

        // Jika tidak memilih provinsi atau gagal hitung bounds provinsi, fit ke rambu bila ada
        if (hasRambu) {
            const bounds = new maplibregl.LngLatBounds();
            features.forEach((f) => bounds.extend(f.geometry.coordinates));
            map.fitBounds(bounds, { padding: 80, duration: 800, maxZoom: 9 });
        }

        console.debug('[Filter] done =>', { url, featuresCount: features.length });
    };

    async function saveSimulation() {
        try {
            if (!simPoint) return;
            const payload = {
                category_id: categoryId ?? null,
                model_id: modelId ?? null,
                costsource_id: costSourceId ?? null,
                disaster_type_id: disasterTypeId ?? null,
                lon: simPoint.lng,
                lat: simPoint.lat,
                address: simDesc ?? '',
                prov_id: simGeo?.prov_id ?? null,
                city_id: simGeo?.city_id ?? null,
                district_id: simGeo?.district_id ?? null,
                subdistrict_id: simGeo?.subdistrict_id ?? null,
            };
            const res = await fetch(apiUrl('rambu-simulasi'), {
                method: 'POST',
                headers: { 
                    'content-type': 'application/json',
                    'x-api-key': import.meta.env.VITE_PUBLIC_API_KEY || '',
                    'Authorization': `Bearer ${JSON.parse(localStorage.getItem('auth') || '{}')?.token || ''}`
                },
                body: JSON.stringify(payload),
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            setSimOpen(false);
            alert('Rambu simulasi berhasil dibuat.');
        } catch (err) {
            alert(err?.message || 'Gagal menyimpan simulasi');
        }
    }

    useEffect(() => {
        // setiap kali categoryId berubah, apply filter berdasar state saat ini
        // jika ingin hanya via tombol, hapus effect ini
        if (categoryId !== null) {
            handleApplyFilter();
        }
    }, [categoryId]);

    //simulation purpose
    useEffect(() => {
        const onKeyDown = (e) => {
            if (e.key !== 'Escape') return;
            const map = mapRef.current;
            const clickSrc = map?.getSource('sim-click');
            clickSrc && clickSrc.setData({ type: 'FeatureCollection', features: [] }); // hide marker
            if (simPopupRef.current) { try { simPopupRef.current.remove(); } catch { } simPopupRef.current = null; }
            setSimOpen(false);
            setSimPoint(null);
            setSimGeo(null);
            setSimErr(null);
            setSimLoading(false);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);

    useEffect(() => {
        const map = mapRef.current;
        if (!map) return;
        const updateScreenPos = () => {
            if (!simPoint) return;
            const p = map.project([simPoint.lng, simPoint.lat]);
            setSimScreen({ x: p.x, y: p.y });
        };
        map.on('move', updateScreenPos);
        map.on('zoom', updateScreenPos);
        return () => {
            map.off('move', updateScreenPos);
            map.off('zoom', updateScreenPos);
        };
    }, [simPoint]);

    // UI sederhana untuk filter provinsi
    return (
        <div style={{ position: "fixed", inset: 0, width: "100vw", height: "100vh", overflow: "hidden", background: "#fff" }}>
            <div ref={mapContainerRef} style={{ position: "fixed", inset: 0, zIndex: 0 }} />
                
                {/* Legenda Peta */}
                <div style={{
                    position: "fixed",
                    bottom: 80,
                    left: 24,
                    background: "rgba(255, 255, 255, 0.95)",
                    backdropFilter: "blur(10px)",
                    border: "1px solid rgba(255, 255, 255, 0.4)",
                    borderRadius: 12,
                    padding: 16,
                    boxShadow: "0 8px 32px rgba(0, 0, 0, 0.15)",
                    zIndex: 10,
                    minWidth: 200,
                    pointerEvents: "none"
                }}>
                    <h4 style={{ margin: "0 0 12px 0", fontSize: 14, fontWeight: "bold", color: "#1e293b", borderBottom: "1px solid #e2e8f0", paddingBottom: 8 }}>
                        Legenda Peta
                    </h4>
                    
                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                        <div>
                            <div style={{ fontSize: 12, fontWeight: 600, color: "#475569", marginBottom: 6 }}>Berdasarkan Jumlah Daun</div>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                    <div style={{ width: 10, height: 10, borderRadius: "50%", background: "#e74c3c" }} />
                                    <span style={{ fontSize: 11, color: "#334155" }}>1 Daun</span>
                                </div>
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                    <div style={{ width: 12, height: 12, borderRadius: "50%", background: "#2ecc71" }} />
                                    <span style={{ fontSize: 11, color: "#334155" }}>2 Daun</span>
                                </div>
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                    <div style={{ width: 14, height: 14, borderRadius: "50%", background: "#f1c40f" }} />
                                    <span style={{ fontSize: 11, color: "#334155" }}>3 Daun</span>
                                </div>
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                    <div style={{ width: 16, height: 16, borderRadius: "50%", background: "#e67e22" }} />
                                    <span style={{ fontSize: 11, color: "#334155" }}>&gt; 3 Daun</span>
                                </div>
                            </div>
                        </div>

                        <div>
                            <div style={{ fontSize: 12, fontWeight: 600, color: "#475569", marginBottom: 6 }}>Kategori / Jenis Khusus</div>
                            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                    <div style={{ width: 14, height: 14, background: "#e74c3c", border: "1px solid #000" }} />
                                    <span style={{ fontSize: 11, color: "#334155" }}>Titik Kumpul (Kotak)</span>
                                </div>
                                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                    <div style={{ width: 0, height: 0, borderLeft: "7px solid transparent", borderRight: "7px solid transparent", borderBottom: "14px solid #8b5cf6", filter: "drop-shadow(0 0 1px #fff)" }} />
                                    <span style={{ fontSize: 11, color: "#334155" }}>Rambu Simulasi (Segitiga)</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>


            {/* Floating Filter Button (di atas map, selalu terlihat) */}
            <button
                type="button"
                onClick={() => setFilterOpen((v) => !v)}
                aria-label="Filter peta"
                title="Filter peta"
                style={{
                    position: "relative", zIndex: 99999, marginTop: 150, left: "94%", transform: "translateX(-100%)",
                    width: 40, height: 40, borderRadius: 20, border: "none", background: "#fff",
                    boxShadow: "0 2px 8px rgba(0,0,0,0.15)", display: "flex", alignItems: "center", justifyContent: "center",
                    cursor: "pointer",
                }}
            >
                <FilterIcon />
            </button>

            {/* Panel Filter (fixed juga) */}
            {filterOpen && (
                <div
                    style={{
                        position: "fixed", top: 170, right: 65, zIndex: 9998,
                        //width: 560, maxHeight: "80vh", overflowY: "auto", padding: 16, borderRadius: 12, background: "#f8fafc",
                        width: 560, maxHeight: "80vh", overflowY: "auto", padding: 12, borderRadius: 12, background: "#f8fafc",
                        boxShadow: "0 4px 12px rgba(0,0,0,0.1)",
                    }}
                >
                    <div style={{ fontSize: 13, fontWeight: 600, color: "#334155", marginBottom: 8 }}>
                        Filter Lokasi
                    </div>

                    {/* Row 1: Provinsi + Kota */}
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                        <div>
                            <label style={{ display: "block", fontSize: 11, color: "#475569", marginBottom: 4 }}>Provinsi</label>
                            <select
                                value={provId ?? ""}
                                onChange={(e) => {
                                    const v = e.target.value;
                                    setProvId(v ? Number(v) : null);
                                    setCityId(null); setDistrictId(null); setSubdistrictId(null);
                                }}
                                disabled={locLoading.prov}
                                style={{ width: "100%", padding: 6, fontSize: 12, borderRadius: 6, border: "1px solid #cbd5e1", height: 32 }}
                            >
                                <option value="">{locLoading.prov ? "Memuat..." : "-- Semua --"}</option>
                                {provOptions.map((opt) => (
                                    <option key={String(opt.value)} value={String(opt.value)}>{opt.label}</option>
                                ))}
                            </select>
                            {locError.prov && <div style={{ color: "#dc2626", fontSize: 11 }}>{locError.prov}</div>}
                        </div>
                        <div>
                            <label style={{ display: "block", fontSize: 11, color: "#475569", marginBottom: 4 }}>Kota</label>
                            <select
                                value={cityId ?? ""}
                                onChange={(e) => {
                                    const v = e.target.value;
                                    setCityId(v ? Number(v) : null);
                                    setDistrictId(null); setSubdistrictId(null);
                                }}
                                disabled={locLoading.city || !provId}
                                style={{ width: "100%", padding: 6, fontSize: 12, borderRadius: 6, border: "1px solid #cbd5e1", height: 32 }}
                            >
                                <option value="">{locLoading.city ? "Memuat..." : "-- Semua --"}</option>
                                {cityId === null && !provId ? null : cityOptions.map((opt) => (
                                    <option key={String(opt.value)} value={String(opt.value)}>{opt.label}</option>
                                ))}
                            </select>
                            {locError.city && <div style={{ color: "#dc2626", fontSize: 11 }}>{locError.city}</div>}
                        </div>
                    </div>
                    {/* Row 2: Kecamatan + Kelurahan */}
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
                        <div>
                            <label style={{ display: "block", fontSize: 11, color: "#475569", marginBottom: 4 }}>Kecamatan</label>
                            <select
                                value={districtId ?? ""}
                                onChange={(e) => {
                                    const v = e.target.value;
                                    setDistrictId(v ? Number(v) : null);
                                    setSubdistrictId(null);
                                }}
                                disabled={locLoading.dist || !cityId}
                                style={{ width: "100%", padding: 6, fontSize: 12, borderRadius: 6, border: "1px solid #cbd5e1", height: 32 }}
                            >
                                <option value="">{locLoading.dist ? "Memuat..." : "-- Semua --"}</option>
                                {districtOptions.map((opt) => (
                                    <option key={String(opt.value)} value={String(opt.value)}>{opt.label}</option>
                                ))}
                            </select>
                            {locError.dist && <div style={{ color: "#dc2626", fontSize: 11 }}>{locError.dist}</div>}
                        </div>
                        <div>
                            <label style={{ display: "block", fontSize: 11, color: "#475569", marginBottom: 4 }}>Kelurahan</label>
                            <select
                                value={subdistrictId ?? ""}
                                onChange={(e) => setSubdistrictId(e.target.value ? Number(e.target.value) : null)}
                                disabled={locLoading.subdist || !districtId}
                                style={{ width: "100%", padding: 6, fontSize: 12, borderRadius: 6, border: "1px solid #cbd5e1", height: 32 }}
                            >
                                <option value="">{locLoading.subdist ? "Memuat..." : "-- Semua --"}</option>
                                {subdistrictOptions.map((opt) => (
                                    <option key={String(opt.value)} value={String(opt.value)}>{opt.label}</option>
                                ))}
                            </select>
                            {locError.subdist && <div style={{ color: "#dc2626", fontSize: 11 }}>{locError.subdist}</div>}
                        </div>
                    </div>
                    {/* Row 3: Kategori + Model */}
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                        <div>
                            <label style={{ display: "block", fontSize: 11, color: "#475569", marginBottom: 4 }}>Kategori</label>
                            <select
                                value={categoryId ?? ""}
                                onChange={(e) => {
                                    const v = e.target.value;
                                    // gunakan Number jika id numeric, fallback ke string agar tidak NaN
                                    setCategoryId(v ? (Number.isFinite(Number(v)) ? Number(v) : String(v)) : null);
                                }}
                                disabled={catLoading}
                                style={{ width: "100%", padding: 6, fontSize: 12, borderRadius: 6, border: "1px solid #cbd5e1", height: 32 }}
                            >
                                <option value="">{catLoading ? "Memuat..." : "-- Semua --"}</option>
                                {categoryOptions.map((opt) => (
                                    <option key={String(opt.value)} value={String(opt.value)}>{opt.label}</option>
                                ))}
                            </select>
                            {catError && <div style={{ color: "#dc2626", fontSize: 11 }}>{catError}</div>}
                        </div>
                        <div>
                            <label style={{ display: "block", fontSize: 11, color: "#475569", marginBottom: 4 }}>Model</label>
                            <select
                                value={modelId ?? ""}
                                onChange={(e) => setModelId(e.target.value ? Number(e.target.value) : null)}
                                disabled={modelLoading}
                                style={{ width: "100%", padding: 6, fontSize: 12, borderRadius: 6, border: "1px solid #cbd5e1", height: 32 }}
                            >
                                <option value="">{modelLoading ? "Memuat..." : "-- Semua --"}</option>
                                {modelOptions.map((opt) => (
                                    <option key={String(opt.value)} value={String(opt.value)}>{opt.label}</option>
                                ))}
                            </select>
                            {modelError && <div style={{ color: "#dc2626", fontSize: 11 }}>{modelError}</div>}
                        </div>
                    </div>
                    {/* Row 4: Sumber Biaya + Jenis Bencana */}
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                        <div>
                            <label style={{ display: "block", fontSize: 11, color: "#475569", marginBottom: 4 }}>Sumber Biaya</label>
                            <select
                                value={costSourceId ?? ""}
                                onChange={(e) => setCostSourceId(e.target.value ? Number(e.target.value) : null)}
                                disabled={costLoading}
                                style={{ width: "100%", padding: 6, fontSize: 12, borderRadius: 6, border: "1px solid #cbd5e1", height: 32 }}
                            >
                                <option value="">{costLoading ? "Memuat..." : "-- Semua --"}</option>
                                {costOptions.map((opt) => (
                                    <option key={String(opt.value)} value={String(opt.value)}>{opt.label}</option>
                                ))}
                            </select>
                            {costError && <div style={{ color: "#dc2626", fontSize: 11 }}>{costError}</div>}
                        </div>
                        <div>
                            <label style={{ display: "block", fontSize: 11, color: "#475569", marginBottom: 4 }}>Jenis Bencana</label>
                            <select
                                value={disasterTypeId ?? ""}
                                onChange={(e) => setDisasterTypeId(e.target.value ? Number(e.target.value) : null)}
                                disabled={disLoading}
                                style={{ width: "100%", padding: 6, fontSize: 12, borderRadius: 6, border: "1px solid #cbd5e1", height: 32 }}
                            >
                                <option value="">{disLoading ? "Memuat..." : "-- Semua --"}</option>
                                {disasterOptions.map((opt) => (
                                    <option key={String(opt.value)} value={String(opt.value)}>{opt.label}</option>
                                ))}
                            </select>
                            {disError && <div style={{ color: "#dc2626", fontSize: 11 }}>{disError}</div>}
                        </div>
                    </div>
                    {/* Row: Status (full width, compact) */}
                    <div style={{ marginBottom: 8 }}>
                        <label style={{ display: "block", fontSize: 11, color: "#475569", marginBottom: 4 }}>Status</label>
                        <select
                            value={status ?? ""}
                            onChange={(e) => {
                                const v = e.target.value;
                                setStatus(v || null);
                            }}
                            style={{ width: "100%", padding: 6, fontSize: 12, borderRadius: 6, border: "1px solid #cbd5e1", height: 32 }}
                        >
                            <option value="">{/* -- Semua Status -- */}-- Semua Status --</option>
                            <option value="draft">Draft</option>
                            <option value="published">Published</option>
                            <option value="rusak">Rusak</option>
                            <option value="hilang">Hilang</option>
                        </select>
                    </div>

                    {/* Tombol Apply Filter */}
                    <div style={{ display: "flex", gap: 8 }}>
                        <button
                            type="button"
                            onClick={handleApplyFilter}
                            style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #0ea5e9", background: "#0ea5e9", color: "#fff", fontSize: 12 }}
                        >
                            Filter
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setProvId(null); setCityId(null); setDistrictId(null); setSubdistrictId(null);
                                setSelectedProv(null);
                                setStatus(null);
                                setCategoryId(null); setModelId(null); setCostSourceId(null); setDisasterTypeId(null);
                                // reset rambu ke semua
                                handleApplyFilter();
                            }}
                            style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", color: "#334155", fontSize: 12 }}
                        >
                            Reset
                        </button>
                    </div>
                    {/* berikan informasi total rambu yang terfilter di sebelah tombol reset */}
                    <div style={{ marginTop: 8, fontSize: 11, color: "#475569" }}>
                        * Total rambu terfilter:
                        {' '}
                        <strong>
                            {/* berikan informasi default, total keseluruhan rambu yang disajikan pertama kali, lalu jika data terfilter, maka ikut jumlah data yg terfilter */}
                            {isFiltered ? filteredCount : totalCount}
                        </strong>
                    </div>

                </div>
            )}

            {/* Overlay modal: pusat + blur background saat simOpen */}
            {simOpen && (
                <div
                    style={{
                        position: "fixed", inset: 0, zIndex: 99998,
                        backdropFilter: "blur(2px)", background: "rgba(15, 23, 42, 0.08)"
                    }}
                    onClick={() => { /* klik overlay tidak menutup agar aman, gunakan tombol Batal */ }}
                />
            )}

            {simOpen && simPoint && (
                <div
                    style={{
                        //position: "fixed", top: 130, left: "50%", transform: "translateX(-50%)",
                        // position: "fixed",
                        // top: (simScreen?.y ?? 130) - 180,            // sedikit di atas titik; sesuaikan offset vertikal
                        // left: (simScreen?.x ?? 0) + 24,              // 24px di kanan titik simulasi
                        // transform: "none",
                        position: "fixed",
                        top: "50%", left: "50%", transform: "translate(-50%, -50%)",
                        zIndex: 99999, width: 520, maxHeight: "70vh", overflowY: "auto",
                        background: "#fff", borderRadius: 12, boxShadow: "0 10px 20px rgba(0,0,0,0.15)", padding: 12
                    }}
                >
                    <div style={{ fontSize: 14, fontWeight: 600, color: "#334155", marginBottom: 8 }}>
                        Form Rambu Simulasi
                    </div>

                    {simGeo && (
                        <div style={{ fontSize: 11, color: "#334155", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: 8, marginBottom: 8 }}>
                            Otomatis dari titik: Provinsi {simGeo.province ?? "-"} • Kota/Kab {simGeo.city ?? "-"} • Kecamatan {simGeo.district ?? "-"} • Kelurahan {simGeo.village ?? simGeo.subdistrict ?? "-"}
                        </div>
                    )}

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                        <div>
                            <label style={{ display: "block", fontSize: 11, color: "#475569", marginBottom: 4 }}>Kategori</label>
                            <select
                                value={categoryId ?? ""}
                                onChange={(e) => {
                                    const v = e.target.value;
                                    setCategoryId(v ? (Number.isFinite(Number(v)) ? Number(v) : String(v)) : null);
                                }}
                                disabled={catLoading}
                                style={{ width: "100%", padding: 6, fontSize: 12, borderRadius: 6, border: "1px solid #cbd5e1", height: 32 }}
                            >
                                <option value="">{catLoading ? "Memuat..." : "-- Pilih Kategori --"}</option>
                                {categoryOptions.map((opt) => (
                                    <option key={String(opt.value)} value={String(opt.value)}>{opt.label}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label style={{ display: "block", fontSize: 11, color: "#475569", marginBottom: 4 }}>Model</label>
                            <select
                                value={modelId ?? ""}
                                onChange={(e) => setModelId(e.target.value ? Number(e.target.value) : null)}
                                disabled={modelLoading}
                                style={{ width: "100%", padding: 6, fontSize: 12, borderRadius: 6, border: "1px solid #cbd5e1", height: 32 }}
                            >
                                <option value="">{modelLoading ? "Memuat..." : "-- Pilih Model --"}</option>
                                {modelOptions.map((opt) => (
                                    <option key={String(opt.value)} value={String(opt.value)}>{opt.label}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label style={{ display: "block", fontSize: 11, color: "#475569", marginBottom: 4 }}>Sumber Biaya</label>
                            <select
                                value={costSourceId ?? ""}
                                onChange={(e) => setCostSourceId(e.target.value ? Number(e.target.value) : null)}
                                disabled={costLoading}
                                style={{ width: "100%", padding: 6, fontSize: 12, borderRadius: 6, border: "1px solid #cbd5e1", height: 32 }}
                            >
                                <option value="">{costLoading ? "Memuat..." : "-- Pilih Sumber Biaya --"}</option>
                                {costOptions.map((opt) => (
                                    <option key={String(opt.value)} value={String(opt.value)}>{opt.label}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label style={{ display: "block", fontSize: 11, color: "#475569", marginBottom: 4 }}>Jenis Bencana</label>
                            <select
                                value={disasterTypeId ?? ""}
                                onChange={(e) => setDisasterTypeId(e.target.value ? Number(e.target.value) : null)}
                                disabled={disLoading}
                                style={{ width: "100%", padding: 6, fontSize: 12, borderRadius: 6, border: "1px solid #cbd5e1", height: 32 }}
                            >
                                <option value="">{disLoading ? "Memuat..." : "-- Pilih Jenis Bencana --"}</option>
                                {disasterOptions.map((opt) => (
                                    <option key={String(opt.value)} value={String(opt.value)}>{opt.label}</option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div style={{ marginTop: 8 }}>
                        <label style={{ display: "block", fontSize: 11, color: "#475569", marginBottom: 4 }}>Alamat/Deskripsi</label>
                        <textarea
                            rows={3}
                            placeholder="Tulis alamat atau deskripsi titik simulasi..."
                            style={{ width: "100%", padding: 8, fontSize: 12, borderRadius: 8, border: "1px solid #cbd5e1" }}
                            onChange={(e) => setSimDesc(e.target.value)}
                        />
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 8 }}>
                        <div>
                            <label style={{ display: "block", fontSize: 11, color: "#475569", marginBottom: 4 }}>Longitude</label>
                            <input value={simPoint.lng} readOnly style={{ width: "100%", padding: 6, fontSize: 12, borderRadius: 6, border: "1px solid #cbd5e1" }} />
                        </div>
                        <div>
                            <label style={{ display: "block", fontSize: 11, color: "#475569", marginBottom: 4 }}>Latitude</label>
                            <input value={simPoint.lat} readOnly style={{ width: "100%", padding: 6, fontSize: 12, borderRadius: 6, border: "1px solid #cbd5e1" }} />
                        </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 8 }}>
                        <div>
                            <label style={{ display: "block", fontSize: 11, color: "#475569", marginBottom: 4 }}>Provinsi</label>
                            <select
                                value={simProvId ?? ""}
                                onChange={(e) => { const v = e.target.value; setSimProvId(v ? Number(v) : null); setSimCityId(null); setSimDistrictId(null); setSimSubdistrictId(null); }}
                                style={{ width: "100%", padding: 6, fontSize: 12, borderRadius: 6, border: "1px solid #cbd5e1" }}
                            >
                                <option value="">{/* -- Pilih Provinsi -- */}-- Pilih Provinsi --</option>
                                {provOptions.map((opt) => (<option key={String(opt.value)} value={String(opt.value)}>{opt.label}</option>))}
                            </select>
                            {simMismatch.prov && <div style={{ color: "#dc2626", fontSize: 11, marginTop: 4 }}>{simMismatch.prov}</div>}
                        </div>
                        <div>
                            <label style={{ display: "block", fontSize: 11, color: "#475569", marginBottom: 4 }}>Kota/Kabupaten</label>
                            <select
                                value={simCityId ?? ""}
                                onChange={(e) => { const v = e.target.value; setSimCityId(v ? Number(v) : null); setSimDistrictId(null); setSimSubdistrictId(null); }}
                                disabled={!simProvId}
                                style={{ width: "100%", padding: 6, fontSize: 12, borderRadius: 6, border: "1px solid #cbd5e1" }}
                            >
                                <option value="">{/* -- Pilih Kota/Kab -- */}-- Pilih Kota/Kab --</option>
                                {cityOptions.map((opt) => (<option key={String(opt.value)} value={String(opt.value)}>{opt.label}</option>))}
                            </select>
                            {simMismatch.city && <div style={{ color: "#dc2626", fontSize: 11, marginTop: 4 }}>{simMismatch.city}</div>}
                        </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 8 }}>
                        <div>
                            <label style={{ display: "block", fontSize: 11, color: "#475569", marginBottom: 4 }}>Kecamatan</label>
                            <select
                                value={simDistrictId ?? ""}
                                onChange={(e) => { const v = e.target.value; setSimDistrictId(v ? Number(v) : null); setSimSubdistrictId(null); }}
                                disabled={!simCityId}
                                style={{ width: "100%", padding: 6, fontSize: 12, borderRadius: 6, border: "1px solid #cbd5e1" }}
                            >
                                <option value="">{/* -- Pilih Kecamatan -- */}-- Pilih Kecamatan --</option>
                                {districtOptions.map((opt) => (<option key={String(opt.value)} value={String(opt.value)}>{opt.label}</option>))}
                            </select>
                            {simMismatch.dist && <div style={{ color: "#dc2626", fontSize: 11, marginTop: 4 }}>{simMismatch.dist}</div>}
                        </div>
                        <div>
                            <label style={{ display: "block", fontSize: 11, color: "#475569", marginBottom: 4 }}>Kelurahan</label>
                            <select
                                value={simSubdistrictId ?? ""}
                                onChange={(e) => { const v = e.target.value; setSimSubdistrictId(v ? Number(v) : null); }}
                                disabled={!simDistrictId}
                                style={{ width: "100%", padding: 6, fontSize: 12, borderRadius: 6, border: "1px solid #cbd5e1" }}
                            >
                                <option value="">{/* -- Pilih Kelurahan -- */}-- Pilih Kelurahan --</option>
                                {subdistrictOptions.map((opt) => (<option key={String(opt.value)} value={String(opt.value)}>{opt.label}</option>))}
                            </select>
                            {simMismatch.subdist && <div style={{ color: "#dc2626", fontSize: 11, marginTop: 4 }}>{simMismatch.subdist}</div>}
                        </div>
                    </div>

                    <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                        <button
                            type="button"
                            onClick={saveSimulation}
                            style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #0ea5e9", background: "#0ea5e9", color: "#fff", fontSize: 12 }}
                        >
                            Simpan
                        </button>
                        <button
                            type="button"
                            onClick={() => { setSimOpen(false); }}
                            style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", color: "#334155", fontSize: 12 }}
                        >
                            Batal
                        </button>
                    </div>
                </div>
            )}

            {/* Modal Detail Rambu */}
            <Modal isOpen={detailModalOpen} toggle={() => setDetailModalOpen(false)} size="lg" centered>
                <ModalHeader toggle={() => setDetailModalOpen(false)} className="border-bottom-0 pb-0 bg-light">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div style={{ 
                            width: '36px', 
                            height: '36px', 
                            borderRadius: '8px', 
                            background: 'rgba(14, 165, 233, 0.1)', 
                            display: 'flex', 
                            alignItems: 'center', 
                            justifyContent: 'center',
                            color: '#0ea5e9'
                        }}>
                            <i className="fas fa-info-circle" style={{ fontSize: '18px' }}></i>
                        </div>
                        <div>
                            <span style={{ fontWeight: 800, fontSize: '16px', color: "#0f172a", display: 'block' }}>Detail Rambu Bencana</span>
                            <span style={{ fontSize: '11px', color: '#64748b' }}>Informasi spesifikasi teknis dan lokasi rambu</span>
                        </div>
                    </div>
                </ModalHeader>
                <ModalBody className="pt-3 pb-4 px-4 bg-light" style={{ borderBottomLeftRadius: '12px', borderBottomRightRadius: '12px' }}>
                    {loadingDetail ? (
                        <div className="text-center py-5">
                            <Spinner color="primary" />
                            <p className="mt-2 text-muted" style={{ fontSize: '13px' }}>Memuat data detail...</p>
                        </div>
                    ) : detailData ? (() => {
                        const siblingLeaves = [];
                        siblingLeaves.push({
                            isPrimary: true,
                            categoryName: detailData.categoryName || detailData.category_name || '-',
                            disasterTypeName: detailData.disasterTypeName || detailData.disaster_type_name || '-',
                        });

                        const parsed = parseDescription(detailData.description);
                        if (parsed.extraLeaves && parsed.extraLeaves.length > 0) {
                            parsed.extraLeaves.forEach((extraLeaf) => {
                                const catOpt = categoryOptions.find(opt => Number(opt.value) === Number(extraLeaf.categoryId));
                                const disOpt = disasterOptions.find(opt => Number(opt.value) === Number(extraLeaf.disasterTypeId));
                                siblingLeaves.push({
                                    isPrimary: false,
                                    categoryName: catOpt ? catOpt.label : `Kategori #${extraLeaf.categoryId}`,
                                    disasterTypeName: disOpt ? disOpt.label : `Bencana #${extraLeaf.disasterTypeId}`,
                                });
                            });
                        }

                        const statusText = String(detailData.status || '').toUpperCase();
                        let statusColor = { bg: '#e2e8f0', text: '#475569', border: '#cbd5e1' };
                        if (statusText === 'PUBLISHED') statusColor = { bg: '#dcfce7', text: '#166534', border: '#bbf7d0' };
                        else if (statusText === 'DRAFT') statusColor = { bg: '#f1f5f9', text: '#475569', border: '#e2e8f0' };
                        else if (statusText === 'RUSAK') statusColor = { bg: '#fef3c7', text: '#92400e', border: '#fde68a' };
                        else if (statusText === 'HILANG') statusColor = { bg: '#fee2e2', text: '#991b1b', border: '#fca5a5' };

                        return (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                {/* Row 1: Left (Media & Geolocation) & Right (Details) */}
                                <div style={{ display: 'grid', gridTemplateColumns: '4fr 6fr', gap: '16px' }}>
                                    
                                    {/* Left Column */}
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                        {/* Photo Card */}
                                        <div style={{ background: '#ffffff', borderRadius: '12px', padding: '12px', border: '1px solid #e2e8f0', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)' }}>
                                            <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', display: 'block', marginBottom: '8px' }}>Dokumentasi Foto</span>
                                            {detailData.photos && detailData.photos.length > 0 ? (
                                                <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '4px' }}>
                                                    {detailData.photos.map((p, i) => (
                                                        <a key={i} href={showImageFromBackend(p.url || p.photo_url)} target="_blank" rel="noreferrer" style={{ flexShrink: 0 }}>
                                                            <img 
                                                                src={showImageFromBackend(p.url || p.photo_url)} 
                                                                alt="Foto Rambu" 
                                                                style={{ 
                                                                    width: '100%', 
                                                                    maxWidth: '220px', 
                                                                    height: '140px', 
                                                                    objectFit: 'cover', 
                                                                    borderRadius: '8px', 
                                                                    border: '1px solid #e2e8f0', 
                                                                    cursor: 'pointer',
                                                                    transition: 'transform 0.2s'
                                                                }} 
                                                                onMouseOver={(e) => e.currentTarget.style.transform = 'scale(1.02)'}
                                                                onMouseOut={(e) => e.currentTarget.style.transform = 'scale(1.0)'}
                                                            />
                                                        </a>
                                                    ))}
                                                </div>
                                            ) : (
                                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '140px', background: '#f8fafc', borderRadius: '8px', border: '1.5px dashed #cbd5e1', color: '#94a3b8', flexDirection: 'column' }}>
                                                    <i className="fas fa-image" style={{ fontSize: '28px', marginBottom: '6px' }}></i>
                                                    <span style={{ fontSize: '11px', fontWeight: 500 }}>Belum Ada Foto Terlampir</span>
                                                </div>
                                            )}
                                        </div>

                                        {/* Geolocation Card */}
                                        <div style={{ background: '#ffffff', borderRadius: '12px', padding: '12px', border: '1px solid #e2e8f0', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)' }}>
                                            <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', display: 'block', marginBottom: '8px' }}>Titik Koordinat</span>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12px' }}>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: '4px' }}>
                                                    <span style={{ color: '#94a3b8' }}>Latitude:</span>
                                                    <span style={{ fontWeight: 600, color: '#1e293b' }}>{detailData.lat || '-'}</span>
                                                </div>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: '4px' }}>
                                                    <span style={{ color: '#94a3b8' }}>Longitude:</span>
                                                    <span style={{ fontWeight: 600, color: '#1e293b' }}>{detailData.lng || '-'}</span>
                                                </div>
                                                <button 
                                                    onClick={() => handleCopyCoords(detailData.lat, detailData.lng)}
                                                    style={{ 
                                                        marginTop: '6px', 
                                                        background: copied ? '#2ecc71' : '#0ea5e9', 
                                                        color: '#fff', 
                                                        border: 'none', 
                                                        borderRadius: '6px', 
                                                        padding: '6px 12px', 
                                                        fontSize: '11px', 
                                                        fontWeight: 600, 
                                                        cursor: 'pointer',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'center',
                                                        gap: '4px',
                                                        transition: 'background 0.2s'
                                                    }}
                                                >
                                                    <i className={copied ? "fas fa-check" : "fas fa-copy"}></i>
                                                    <span>{copied ? "Berhasil Disalin!" : "Salin Koordinat"}</span>
                                                </button>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Right Column: Details & Address */}
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                        {/* Detail Card */}
                                        <div style={{ background: '#ffffff', borderRadius: '12px', padding: '16px', border: '1px solid #e2e8f0', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)' }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                                                <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Spesifikasi Rambu</span>
                                                <span style={{ 
                                                    fontSize: '10px', 
                                                    fontWeight: 800, 
                                                    padding: '3px 8px', 
                                                    borderRadius: '6px', 
                                                    background: statusColor.bg, 
                                                    color: statusColor.text,
                                                    border: `1px solid ${statusColor.border}`
                                                }}>
                                                    {statusText}
                                                </span>
                                            </div>

                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '13px' }}>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: '6px' }}>
                                                    <span style={{ color: '#64748b' }}>ID Rambu:</span>
                                                    <span style={{ fontWeight: 700, color: '#0f172a' }}>{detailData.id}</span>
                                                </div>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: '6px' }}>
                                                    <span style={{ color: '#64748b' }}>Model Rambu:</span>
                                                    <span style={{ fontWeight: 600, color: '#0ea5e9' }}>
                                                        <i className="fas fa-sign-out-alt me-1" style={{ transform: 'rotate(90deg)' }}></i>
                                                        {detailData.model || detailData.RambuProps?.[0]?.model_name || '-'}
                                                    </span>
                                                </div>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: '6px' }}>
                                                    <span style={{ color: '#64748b' }}>Kategori Utama:</span>
                                                    <span style={{ fontWeight: 600, color: '#1e293b' }}>{detailData.categoryName || detailData.category_name || '-'}</span>
                                                </div>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: '6px' }}>
                                                    <span style={{ color: '#64748b' }}>Jenis Bencana:</span>
                                                    <span style={{ fontWeight: 600, color: '#1e293b' }}>{detailData.disasterTypeName || detailData.disaster_type_name || '-'}</span>
                                                </div>
                                                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #f1f5f9', paddingBottom: '6px' }}>
                                                    <span style={{ color: '#64748b' }}>Sumber Dana:</span>
                                                    <span style={{ fontWeight: 600, color: '#1e293b' }}>{detailData.costsource || detailData.cost_source || '-'}</span>
                                                </div>
                                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                    <span style={{ color: '#64748b' }}>Tahun Anggaran:</span>
                                                    <span style={{ fontWeight: 600, color: '#1e293b' }}>{detailData.year || (detailData.RambuProps?.[0]?.year) || '-'}</span>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Location Card */}
                                        <div style={{ background: '#ffffff', borderRadius: '12px', padding: '16px', border: '1px solid #e2e8f0', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)' }}>
                                            <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', display: 'block', marginBottom: '12px' }}>Wilayah Administratif</span>
                                            
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '13px' }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                                    <div style={{ width: '20px', display: 'flex', justifyContent: 'center', color: '#64748b' }}><i className="fas fa-map-marked-alt"></i></div>
                                                    <div style={{ display: 'flex', flexGrow: 1, justifyContent: 'space-between' }}>
                                                        <span style={{ color: '#64748b' }}>Provinsi:</span>
                                                        <span style={{ fontWeight: 600, color: '#1e293b' }}>{detailData.provinceName || detailData.prov_name || '-'}</span>
                                                    </div>
                                                </div>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                                    <div style={{ width: '20px', display: 'flex', justifyContent: 'center', color: '#64748b' }}><i className="fas fa-city"></i></div>
                                                    <div style={{ display: 'flex', flexGrow: 1, justifyContent: 'space-between' }}>
                                                        <span style={{ color: '#64748b' }}>Kota/Kabupaten:</span>
                                                        <span style={{ fontWeight: 600, color: '#1e293b' }}>{detailData.cityName || detailData.city_name || '-'}</span>
                                                    </div>
                                                </div>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                                    <div style={{ width: '20px', display: 'flex', justifyContent: 'center', color: '#64748b' }}><i className="fas fa-directions"></i></div>
                                                    <div style={{ display: 'flex', flexGrow: 1, justifyContent: 'space-between' }}>
                                                        <span style={{ color: '#64748b' }}>Kecamatan:</span>
                                                        <span style={{ fontWeight: 600, color: '#1e293b' }}>{detailData.districtName || detailData.district_name || '-'}</span>
                                                    </div>
                                                </div>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                                    <div style={{ width: '20px', display: 'flex', justifyContent: 'center', color: '#64748b' }}><i className="fas fa-map-marker-alt"></i></div>
                                                    <div style={{ display: 'flex', flexGrow: 1, justifyContent: 'space-between' }}>
                                                        <span style={{ color: '#64748b' }}>Desa/Kelurahan:</span>
                                                        <span style={{ fontWeight: 600, color: '#1e293b' }}>{detailData.subdistrictName || detailData.subdistrict_name || '-'}</span>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Row 2: Description & Specifications */}
                                {detailData.description && (
                                    <div style={{ background: '#ffffff', borderRadius: '12px', padding: '16px', border: '1px solid #e2e8f0', borderLeft: '4px solid #0ea5e9', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)' }}>
                                        <h6 style={{ color: '#0f172a', fontSize: '12px', fontWeight: 700, marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                            <i className="fas fa-file-alt text-primary"></i>
                                            <span>DESKRIPSI & SPESIFIKASI TAMBAHAN</span>
                                        </h6>
                                        <div style={{ fontSize: '13px', color: '#334155', whiteSpace: 'pre-wrap', lineHeight: '1.5' }}>
                                            {parsed.text || detailData.description}
                                        </div>
                                    </div>
                                )}

                                {/* Row 3: Sibling Leaves List (Jika > 1 daun) */}
                                {siblingLeaves.length > 1 ? (
                                    <div style={{ background: '#ffffff', borderRadius: '12px', padding: '16px', border: '1px solid #e2e8f0', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)' }}>
                                        <h6 style={{ color: '#0f172a', fontSize: '13px', fontWeight: 700, marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                            <i className="fas fa-layer-group text-primary" style={{ fontSize: '16px' }}></i>
                                            <span>Daftar Konfigurasi Daun Rambu ({siblingLeaves.length} Daun)</span>
                                        </h6>
                                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                                            {siblingLeaves.map((leaf, index) => (
                                                <div key={index} style={{
                                                    background: leaf.isPrimary ? 'rgba(14, 165, 233, 0.03)' : '#f8fafc',
                                                    border: leaf.isPrimary ? '1px solid rgba(14, 165, 233, 0.2)' : '1px solid #e2e8f0',
                                                    borderRadius: '10px',
                                                    padding: '12px',
                                                    transition: 'all 0.2s',
                                                    boxShadow: '0 2px 4px rgba(0,0,0,0.01)'
                                                }}
                                                onMouseOver={(e) => {
                                                    e.currentTarget.style.borderColor = '#0ea5e9';
                                                    e.currentTarget.style.boxShadow = '0 4px 6px rgba(0,0,0,0.05)';
                                                }}
                                                onMouseOut={(e) => {
                                                    e.currentTarget.style.borderColor = leaf.isPrimary ? 'rgba(14, 165, 233, 0.2)' : '#e2e8f0';
                                                    e.currentTarget.style.boxShadow = '0 2px 4px rgba(0,0,0,0.01)';
                                                }}
                                                >
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                                        <span style={{
                                                            fontSize: '10px',
                                                            fontWeight: 800,
                                                            padding: '2px 8px',
                                                            borderRadius: '5px',
                                                            background: leaf.isPrimary ? '#0ea5e9' : '#64748b',
                                                            color: '#ffffff',
                                                            textTransform: 'uppercase'
                                                        }}>
                                                            Daun {index + 1} {leaf.isPrimary ? '(Utama)' : ''}
                                                        </span>
                                                    </div>
                                                    <div style={{ fontSize: '13px', color: '#0f172a', fontWeight: 700, marginBottom: '4px' }}>
                                                        {leaf.categoryName}
                                                    </div>
                                                    <div style={{ fontSize: '11px', color: '#64748b' }}>
                                                        <span style={{ fontWeight: 600 }}>Bahaya:</span> {leaf.disasterTypeName}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                ) : (
                                    /* Jika model menunjukkan daun > 1 (e.g. daun 2, daun 3) tetapi siblingLeaves.length hanya 1, tampilkan placeholder petunjuk konfigurasi */
                                    (detailData.model || '').toLowerCase().includes('daun') && 
                                    !((detailData.model || '').toLowerCase().includes('daun 1')) && (
                                        <div style={{ background: '#fffbeb', borderRadius: '12px', padding: '16px', border: '1px solid #fef3c7', display: 'flex', gap: '12px', alignItems: 'center' }}>
                                            <i className="fas fa-exclamation-triangle text-warning" style={{ fontSize: '20px' }}></i>
                                            <div style={{ fontSize: '12px', color: '#92400e' }}>
                                                <strong style={{ display: 'block', marginBottom: '2px' }}>Info Daun Rambu</strong>
                                                Model rambu ini adalah <strong>{detailData.model}</strong>, namun konfigurasi daun tambahan belum diisi pada spesifikasi rambu ini.
                                            </div>
                                        </div>
                                    )
                                )}
                            </div>
                        );
                    })() : (
                        <div className="text-center py-4 text-muted">Data tidak ditemukan.</div>
                    )}
                </ModalBody>
            </Modal>
        </div>

    );
}
