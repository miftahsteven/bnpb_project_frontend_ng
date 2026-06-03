// src/components/filter.
import React, { useMemo, useState, useEffect, useRef } from "react";
import PropTypes from 'prop-types';
import { MapPin, Edit, Trash2, Filter, FileSpreadsheet, Plus, File as FileIcon, CheckCircle, AlertTriangle, XCircle, Loader2, RefreshCw, Camera, Upload, Trash } from 'lucide-react';
import { Modal, ModalHeader, ModalBody, ModalFooter, Button, Label, Input, Row, Col, Spinner, Alert, Card, CardBody } from 'reactstrap';

//import components
import Breadcrumbs from '../../components/Common/Breadcrumb';
import TableContainer from '../../components/Common/TableContainer';
import useRambu from '../../hooks/useRambu';
import { useOptions, useCategories, useDisasterTypes, useModels, useCostSources } from '../../hooks/useOptions';
import useGeografis from '../../hooks/useGeografis';
import maplibregl from "maplibre-gl";
import 'maplibre-gl/dist/maplibre-gl.css';
import { toast } from "react-toastify"
import * as XLSX from "xlsx";
import useExcel from '../../hooks/useExcel';
import api from '../../api/axios';


const MAPTILER_KEY = import.meta.env.VITE_APP_API_MAPTILER;
const styleUrl = `https://api.maptiler.com/maps/streets-v4/style.json?key=${MAPTILER_KEY}`;

const formatCoord = (val) => {
    if (val == null || val === '') return '';
    const num = Number(val);
    return isNaN(num) ? String(val).trim() : num.toFixed(5);
};

const parseDescription = (desc) => {
    if (!desc) return { text: '', extraLeaves: [] };
    const str = String(desc).trim();
    if (str.startsWith('{') && str.endsWith('}')) {
        try {
            const parsed = JSON.parse(str);
            if (parsed && Array.isArray(parsed.extraLeaves)) {
                return {
                    text: parsed.text || '',
                    extraLeaves: parsed.extraLeaves
                };
            }
        } catch (e) {
            // Fallback
        }
    }
    return { text: desc, extraLeaves: [] };
};

const ListRambu = () => {
    // Load auth user info for regional checks
    const authData = useMemo(() => {
        try {
            return JSON.parse(localStorage.getItem('auth') || '{}');
        } catch {
            return {};
        }
    }, []);
    const isSuperadmin = authData.role === 1;
    const userProvId = authData.prov_id;
    const userCityId = authData.city_id;

    const { data: rawData, loading, error, createRambu, updateRambu, deleteRambu, detailRambu, pagination, setPagination, fetchRambu, deleteTrashRambu, getRambuForEdit, updateRambuStatus, fetchAllRambu } = useRambu();
    const { getGeografis } = useGeografis();
    const { importExcel, parseExcel, uploadTempPhoto, importExcelBulk, loading: importLoading } = useExcel();



    // Pagination State for Table
    const paginationState = useMemo(() => {
      return {
        pageIndex: pagination.page - 1,
        pageSize: pagination.pageSize,
      };
    }, [pagination.page, pagination.pageSize]);

    const pageCount = Math.ceil(pagination.total / pagination.pageSize);

    const handlePaginationChange = (updater) => {
      setPagination(prev => {
        const newPagination = typeof updater === 'function'
          ? updater({ pageIndex: prev.page - 1, pageSize: prev.pageSize })
          : updater;

        return {
          ...prev,
          page: newPagination.pageIndex + 1,
          pageSize: newPagination.pageSize
        };
      });
    };
    const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
    const [isFiltered, setIsFiltered] = useState(false);
    const [filterValues, setFilterValues] = useState({
        prov_id: !isSuperadmin && userProvId ? String(userProvId) : '',
        city_id: !isSuperadmin && userCityId ? String(userCityId) : '',
        district_id: '',
        subdistrict_id: '',
        categoryId: '',
        disasterTypeId: '',
        status: '',
        leafCount: ''
    });
    const [searchTerm, setSearchTerm] = useState('');

    const data = useMemo(() => {
        if (!rawData) return [];
        
        const grouped = [];
        const seen = new Map();
        
        rawData.forEach(item => {
            if (!item.lat || !item.lng) {
                grouped.push({ ...item });
                return;
            }
            const key = `${formatCoord(item.lat)}_${formatCoord(item.lng)}`;
            if (seen.has(key)) {
                // Duplicate row at the same coordinate: group/merge into a single pole record
                const primaryIndex = seen.get(key);
                const primary = grouped[primaryIndex];
                
                // Parse leaf configurations
                const primaryParsed = parseDescription(primary.description);
                const itemParsed = parseDescription(item.description);
                
                // Extra leaves to merge
                const newExtraLeaves = [
                    { categoryId: item.categoryId, disasterTypeId: item.disasterTypeId },
                    ...(itemParsed.extraLeaves || [])
                ];
                
                const mergedExtraLeaves = [...(primaryParsed.extraLeaves || [])];
                newExtraLeaves.forEach(leaf => {
                    const exists = mergedExtraLeaves.some(el => 
                        String(el.categoryId) === String(leaf.categoryId) && 
                        String(el.disasterTypeId) === String(leaf.disasterTypeId)
                    );
                    if (!exists) {
                        mergedExtraLeaves.push(leaf);
                    }
                });
                
                // Unified serialization in primary record's description field
                primary.description = JSON.stringify({
                    text: primaryParsed.text || '',
                    extraLeaves: mergedExtraLeaves
                });
            } else {
                grouped.push({ ...item });
                seen.set(key, grouped.length - 1);
            }
        });
        
        if (filterValues.leafCount) {
            return grouped.filter(item => {
                const parsed = parseDescription(item.description);
                const count = 1 + (parsed.extraLeaves || []).length;
                if (filterValues.leafCount === '1') return count === 1;
                if (filterValues.leafCount === '2') return count === 2;
                if (filterValues.leafCount === '3') return count === 3;
                if (filterValues.leafCount === '>3') return count > 3;
                return true;
            });
        }
        
        return grouped;
    }, [rawData, filterValues.leafCount]);

    // Unified Pagination Effect: runs whenever page or pageSize changes
    useEffect(() => {
        fetchRambu(pagination.page, pagination.pageSize, { ...filterValues, search: searchTerm });
    }, [pagination.page, pagination.pageSize]);

    // Search trigger: resets page to 1
    useEffect(() => {
        setPagination(prev => {
            if (prev.page !== 1) {
                return { ...prev, page: 1 };
            }
            // If already on page 1, fetch manually
            fetchRambu(1, prev.pageSize, { ...filterValues, search: searchTerm });
            return prev;
        });
    }, [searchTerm]);

    // Add Form State
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [addForm, setAddForm] = useState({
        categoryId: '',
        description: '',
        lat: '',
        lng: '',
        prov_id: !isSuperadmin && userProvId ? String(userProvId) : '',
        city_id: !isSuperadmin && userCityId ? String(userCityId) : '',
        district_id: '',
        subdistrict_id: '',
        disasterTypeId: '',
        model_id: '',
        cost_id: '',
        year: new Date().getFullYear(),
    });
    const [addFiles, setAddFiles] = useState([]); // Array of { file, preview }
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

    const [editLeaves, setEditLeaves] = useState([
        { categoryId: '', disasterTypeId: '' }
    ]);
    const updateEditLeaf = (index, data) => {
        setEditLeaves(prev => {
            const next = [...prev];
            next[index] = { ...next[index], ...data };
            return next;
        });
    };

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [pendingLocation, setPendingLocation] = useState(null);

    // Delete Modal State
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [rambuToDeleteId, setRambuToDeleteId] = useState(null);
    const [isImportExcelModalOpen, setIsImportExcelModalOpen] = useState(false);    

    // Detail Modal State
    const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
    const [importFile, setImportFile] = useState(null); // State for Excel file
    const [importResult, setImportResult] = useState(null); // { type: 'success'|'error', message: string, details?: [] }
    const [detailData, setDetailData] = useState(null);

    // Leaves Modal State
    const [isLeavesModalOpen, setIsLeavesModalOpen] = useState(false);
    const [activeLeaves, setActiveLeaves] = useState([]);

    // Premium Bulk Import states
    const [parsedRows, setParsedRows] = useState([]);
    const [existingRambus, setExistingRambus] = useState([]);
    const [cityCache, setCityCache] = useState({});
    const [districtCache, setDistrictCache] = useState({});
    const [subdistrictCache, setSubdistrictCache] = useState({});
    const [bulkActionCol, setBulkActionCol] = useState('');
    const [bulkActionVal, setBulkActionVal] = useState('');
    const [photoModalRowIdx, setPhotoModalRowIdx] = useState(null);
    const [isPhotoModalOpen, setIsPhotoModalOpen] = useState(false);
    const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
    const detailMapContainerRef = useRef(null);
    const detailMapRef = useRef(null);

    // Detail Map Effect
    useEffect(() => {
        if (isDetailModalOpen && detailData && detailMapContainerRef.current) {
            if (detailMapRef.current) return;

            // Handle potential coord field names
            const lat = parseFloat(detailData.lat || detailData.latitude || 0);
            const lng = parseFloat(detailData.lng || detailData.longitude || 0);
            
            if (!lat || !lng) return;

            try {
                const map = new maplibregl.Map({
                    container: detailMapContainerRef.current,
                    style: styleUrl,
                    center: [lng, lat],
                    zoom: 15,
                    attributionControl: false,
                });

                map.addControl(new maplibregl.NavigationControl(), 'top-right');
                
                new maplibregl.Marker({ color: 'red' })
                    .setLngLat([lng, lat])
                    .addTo(map);

                detailMapRef.current = map;
            } catch(e) {
                console.error("Map init error:", e);
            }
        } else if (!isDetailModalOpen) {
             if (detailMapRef.current) {
                 detailMapRef.current.remove();
                 detailMapRef.current = null;
             }
        }
    }, [isDetailModalOpen, detailData]);

    // Edit Form State
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [currentRambuId, setCurrentRambuId] = useState(null);
    const [editForm, setEditForm] = useState({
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
    });
    const [editFiles, setEditFiles] = useState([]); // New files
    const [existingPhotos, setExistingPhotos] = useState([]); // Existing photos from DB
    const [deletePhotoIds, setDeletePhotoIds] = useState([]); // IDs to delete
    const [pendingEditLocation, setPendingEditLocation] = useState(null);
    const [initialEditValues, setInitialEditValues] = useState({ lat: '', lng: '' });

    // Filter Options
    const { provOptions, cityOptions, districtOptions, subdistrictOptions } = useOptions({ 
        provId: filterValues.prov_id, 
        cityId: filterValues.city_id, 
        districtId: filterValues.district_id,
        subdistrictId: filterValues.subdistrict_id
    });
    
    // Add Form Options (Independent from Filter)
    const { 
        provOptions: addProvOptions, 
        cityOptions: addCityOptions, 
        districtOptions: addDistrictOptions, 
        subdistrictOptions: addSubdistrictOptions 
    } = useOptions({ 
        provId: addForm.prov_id, 
        cityId: addForm.city_id, 
        districtId: addForm.district_id,
        subdistrictId: addForm.subdistrict_id
    });

    // Edit Form Options
    const { 
        provOptions: editProvOptions, 
        cityOptions: editCityOptions, 
        districtOptions: editDistrictOptions, 
        subdistrictOptions: editSubdistrictOptions 
    } = useOptions({ 
        provId: editForm.prov_id, 
        cityId: editForm.city_id, 
        districtId: editForm.district_id,
        subdistrictId: editForm.subdistrict_id
    });

    const { options: categoryOptions } = useCategories();
    const { options: disasterTypeOptions } = useDisasterTypes();
    const { options: modelOptions } = useModels();
    const { options: costSourceOptions } = useCostSources();

    const statusOptions = ['draft', 'published', 'rusak', 'hilang', 'simulation'];
    
    // Year Options (2 years ago to 1 year ahead)
    const currentYear = new Date().getFullYear();
    const yearOptions = [currentYear - 2, currentYear - 1, currentYear, currentYear + 1];

    // Live coordinate duplicate checks
    const addLatStr = formatCoord(addForm.lat);
    const addLngStr = formatCoord(addForm.lng);
    const isAddDuplicate = addLatStr && addLngStr && existingRambus.some(er => 
        formatCoord(er.lat) === addLatStr && 
        formatCoord(er.lng) === addLngStr
    );

    const editLatStr = formatCoord(editForm.lat);
    const editLngStr = formatCoord(editForm.lng);
    const isEditDuplicate = editLatStr && editLngStr && existingRambus.some(er => 
        String(er.id) !== String(currentRambuId) &&
        formatCoord(er.lat) === editLatStr && 
        formatCoord(er.lng) === editLngStr
    );

    // Dynamic Leaf syncing when Model changes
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

    // Dynamic Edit Leaf syncing when Edit Model changes
    useEffect(() => {
        if (!modelOptions || modelOptions.length === 0) return;
        const selectedModel = modelOptions.find(opt => String(opt.value) === String(editForm.model_id));
        const modelName = selectedModel ? selectedModel.label : '';
        
        let count = 1;
        if (modelName.toLowerCase().includes("daun 2")) count = 2;
        else if (modelName.toLowerCase().includes("daun 3")) count = 3;
        else if (modelName.toLowerCase().includes("daun > 3")) count = editForm.customLeafCount || 4;
        
        setEditLeaves(prev => {
            const newLeaves = [];
            for (let i = 0; i < count; i++) {
                newLeaves.push(prev[i] || { categoryId: '', disasterTypeId: '' });
            }
            return newLeaves;
        });
    }, [editForm.model_id, editForm.customLeafCount, modelOptions]);

    // Stats calculation logic for dashboard widget
    const [stats, setStats] = useState({
        total: 0,
        draft: 0,
        published: 0,
        rusak: 0,
        hilang: 0
    });

    useEffect(() => {
        const loadStats = async () => {
            const baseStatsFilter = {};
            if (!isSuperadmin) {
                if (userProvId) baseStatsFilter.prov_id = String(userProvId);
                if (userCityId) baseStatsFilter.city_id = String(userCityId);
            }
            const allItems = await fetchAllRambu(baseStatsFilter);
            const counts = {
                total: allItems.length,
                draft: allItems.filter(item => item.status === 'draft').length,
                published: allItems.filter(item => item.status === 'published').length,
                rusak: allItems.filter(item => item.status === 'rusak').length,
                hilang: allItems.filter(item => item.status === 'hilang').length
            };
            setStats(counts);
        };
        loadStats();
    }, [data]);
    const [pendingReportsCount, setPendingReportsCount] = useState(0);

    useEffect(() => {
        const loadPendingReports = async () => {
            try {
                const res = await api.get('/public-reports?status=Menunggu Verifikasi');
                setPendingReportsCount(res.data.total || 0);
            } catch (err) {
                console.error("Failed to load pending reports count:", err);
            }
        };
        loadPendingReports();
    }, [data]);
    // Filter Handlers
    const handleFilterChange = (e) => {
        const { name, value } = e.target;
        setFilterValues(prev => ({
            ...prev,
            [name]: value,
            // Reset child dependencies when parent changes
            ...(name === 'prov_id' && { city_id: '', district_id: '', subdistrict_id: '' }),
            ...(name === 'city_id' && { district_id: '', subdistrict_id: '' }),
            ...(name === 'district_id' && { subdistrict_id: '' }),
        }));
    };
    const handleImportToExcel = () => {
        setIsImportExcelModalOpen(true);
        setImportFile(null);
        setImportResult(null);
        setParsedRows([]);
    };

    const handleToggleImportModal = () => {
        setIsImportExcelModalOpen(!isImportExcelModalOpen);
        setParsedRows([]);
        setImportFile(null);
        setImportResult(null);
    };

    const loadCitiesForProv = async (provId) => {
        if (!provId || cityCache[provId]) return;
        try {
            const res = await api.get(`/locations/cities?prov_id=${provId}`);
            const opts = (res.data || []).map(c => ({ value: c.id, label: c.name }));
            setCityCache(prev => ({ ...prev, [provId]: opts }));
        } catch (e) {
            console.error("Error loading cities:", e);
        }
    };

    const loadDistrictsForCity = async (cityId) => {
        if (!cityId || districtCache[cityId]) return;
        try {
            const res = await api.get(`/locations/districts?city_id=${cityId}`);
            const opts = (res.data || []).map(d => ({ value: d.id, label: d.name }));
            setDistrictCache(prev => ({ ...prev, [cityId]: opts }));
        } catch (e) {
            console.error("Error loading districts:", e);
        }
    };

    const loadSubdistrictsForDistrict = async (districtId) => {
        if (!districtId || subdistrictCache[districtId]) return;
        try {
            const res = await api.get(`/locations/subdistricts?district_id=${districtId}`);
            const opts = (res.data || []).map(s => ({ value: s.id, label: s.name }));
            setSubdistrictCache(prev => ({ ...prev, [districtId]: opts }));
        } catch (e) {
            console.error("Error loading subdistricts:", e);
        }
    };

    const handleUploadExcel = async () => {
        if (!importFile) {
            alert("Pilih file excel terlebih dahulu");
            return;
        }
        
        setImportResult(null);
        setParsedRows([]);
        try {
            // Fetch all existing rambu coordinates for duplicate checking
            const allItems = await fetchAllRambu();
            setExistingRambus(allItems || []);

            const res = await parseExcel(importFile);
            if (res.success && res.data) {
                setParsedRows(res.data);
                toast.success(res.message || "File berhasil diproses. Silakan review data.");
                
                // Pre-load location options in parallel
                const uniqueProvs = [...new Set(res.data.map(r => r.prov_id).filter(Boolean))];
                const uniqueCities = [...new Set(res.data.map(r => r.city_id).filter(Boolean))];
                const uniqueDistricts = [...new Set(res.data.map(r => r.district_id).filter(Boolean))];

                await Promise.all([
                    ...uniqueProvs.map(loadCitiesForProv),
                    ...uniqueCities.map(loadDistrictsForCity),
                    ...uniqueDistricts.map(loadSubdistrictsForDistrict)
                ]);
            }
        } catch (e) {
            console.error(e);
            const errResponse = e.response?.data;
            const validationErrors = errResponse?.errors || [];
            const errMsg = errResponse?.message || e.message || "Terjadi kesalahan sistem";
            setImportResult({
                type: 'error',
                message: "Gagal memproses file: " + errMsg,
                details: Array.isArray(validationErrors) && validationErrors.length > 0 ? validationErrors : null
            });
        }
    };

    const updateRow = (index, fields) => {
        setParsedRows(prev => {
            const next = [...prev];
            next[index] = { ...next[index], ...fields };
            return next;
        });
    };

    const handleDeleteImportRow = (index) => {
        setParsedRows(prev => prev.filter((_, idx) => idx !== index));
        toast.info("Baris import dihapus.");
    };

    const handleResolveGPS = async (index) => {
        const row = parsedRows[index];
        if (!row.lat || !row.lng) {
            toast.error("Latitude dan Longitude harus diisi untuk cek wilayah!");
            return;
        }
        
        const toastId = toast.loading(`Mengecek wilayah baris #${index + 1}...`);
        try {
            const result = await getGeografis(row.lat, row.lng);
            if (result) {
                const provName = result.province;
                const cityName = result.city;
                const districtName = result.district;
                const subdistrictName = result.village;

                const provRes = await api.get(`/locations/provinces?q=${encodeURIComponent(provName)}`);
                const provObj = provRes.data?.[0];
                if (!provObj) throw new Error(`Provinsi "${provName}" tidak ditemukan di database.`);
                
                const cityRes = await api.get(`/locations/cities?prov_id=${provObj.id}&q=${encodeURIComponent(cityName)}`);
                const cityObj = cityRes.data?.[0];
                if (!cityObj) throw new Error(`Kota "${cityName}" tidak ditemukan di database.`);
                
                const distRes = await api.get(`/locations/districts?city_id=${cityObj.id}&q=${encodeURIComponent(districtName)}`);
                const distObj = distRes.data?.[0];
                if (!distObj) throw new Error(`Kecamatan "${districtName}" tidak ditemukan di database.`);
                
                const subdistRes = await api.get(`/locations/subdistricts?district_id=${distObj.id}&q=${encodeURIComponent(subdistrictName)}`);
                const subdistObj = subdistRes.data?.[0];
                if (!subdistObj) throw new Error(`Desa "${subdistrictName}" tidak ditemukan di database.`);

                await loadCitiesForProv(provObj.id);
                await loadDistrictsForCity(cityObj.id);
                await loadSubdistrictsForDistrict(distObj.id);

                updateRow(index, {
                    prov_id: provObj.id,
                    city_id: cityObj.id,
                    district_id: distObj.id,
                    subdistrict_id: subdistObj.id
                });
                
                toast.update(toastId, { render: `Wilayah berhasil disinkronisasi ke: ${subdistrictName}, Kec. ${districtName}`, type: "success", isLoading: false, autoClose: 3000 });
            } else {
                toast.update(toastId, { render: "Gagal menemukan data wilayah untuk koordinat tersebut.", type: "error", isLoading: false, autoClose: 3000 });
            }
        } catch (err) {
            console.error("GPS resolution failed:", err);
            toast.update(toastId, { render: `Penyelarasan gagal: ${err.message}`, type: "error", isLoading: false, autoClose: 4000 });
        }
    };

    const handleApplyBulkAction = () => {
        if (!bulkActionCol) {
            toast.error("Pilih kolom terlebih dahulu!");
            return;
        }
        if (bulkActionVal === undefined || bulkActionVal === '') {
            toast.error("Pilih nilai untuk diterapkan!");
            return;
        }

        setParsedRows(prev => {
            return prev.map(row => ({
                ...row,
                [bulkActionCol]: bulkActionVal
            }));
        });

        if (bulkActionCol === 'prov_id') {
            loadCitiesForProv(bulkActionVal);
        } else if (bulkActionCol === 'city_id') {
            loadDistrictsForCity(bulkActionVal);
        } else if (bulkActionCol === 'district_id') {
            loadSubdistrictsForDistrict(bulkActionVal);
        }

        toast.success(`Berhasil menerapkan nilai ke semua ${parsedRows.length} data!`);
    };

    const handleSaveBulk = async () => {
        if (!parsedRows || parsedRows.length === 0) {
            toast.error("Tidak ada data untuk disimpan!");
            return;
        }

        const invalidRows = [];
        for (let i = 0; i < parsedRows.length; i++) {
            const r = parsedRows[i];
            const missing = [];
            if (!r.lat || isNaN(parseFloat(r.lat))) missing.push("Latitude");
            if (!r.lng || isNaN(parseFloat(r.lng))) missing.push("Longitude");
            if (!r.categoryId) missing.push("Jenis Rambu");
            if (!r.disasterTypeId) missing.push("Jenis Bencana");
            if (!r.prov_id || !r.city_id || !r.district_id || !r.subdistrict_id) missing.push("Wilayah lokasi");

            if (missing.length > 0) {
                invalidRows.push(`Baris #${i + 1}: ${missing.join(", ")} belum lengkap.`);
            }
        }

        if (invalidRows.length > 0) {
            setImportResult({
                type: 'error',
                message: "Terdapat data yang belum lengkap. Silakan periksa kembali list review data di bawah ini.",
                details: invalidRows
            });
            toast.error("Gagal Menyimpan: Beberapa data wajib belum lengkap!");
            return;
        }

        const toastId = toast.loading("Menyimpan semua data secara bulk...");
        try {
            const res = await importExcelBulk(parsedRows);
            if (res.success) {
                toast.update(toastId, { render: res.message || "Bulk import berhasil disimpan!", type: "success", isLoading: false, autoClose: 3000 });
                setIsImportExcelModalOpen(false);
                setParsedRows([]);
                setImportFile(null);
                setImportResult(null);
                fetchRambu(pagination.page, pagination.pageSize);
            }
        } catch (e) {
            console.error("Bulk save error:", e);
            const errMsg = e.response?.data?.message || e.message || "Gagal melakukan bulk import";
            toast.update(toastId, { render: errMsg, type: "error", isLoading: false, autoClose: 4000 });
            setImportResult({
                type: 'error',
                message: "Penyimpanan Bulk Gagal: " + errMsg
            });
        }
    };

    const handleTempPhotoChange = async (e) => {
        const files = Array.from(e.target.files);
        if (!files.length) return;

        const row = parsedRows[photoModalRowIdx];
        if (row.photos.length + files.length > 4) {
            toast.error("Maksimal 4 foto diperbolehkan per Rambu.");
            return;
        }

        setIsUploadingPhoto(true);
        const toastId = toast.loading("Mengunggah foto...");
        try {
            const newPhotos = [];
            for (const file of files) {
                const uploaded = await uploadTempPhoto(file);
                newPhotos.push({
                    url: uploaded.url,
                    checksum: uploaded.checksum,
                    meta: uploaded.meta || null
                });
            }

            setParsedRows(prev => {
                const next = [...prev];
                next[photoModalRowIdx] = {
                    ...next[photoModalRowIdx],
                    photos: [...next[photoModalRowIdx].photos, ...newPhotos]
                };
                return next;
            });

            toast.update(toastId, { render: "Foto berhasil diunggah!", type: "success", isLoading: false, autoClose: 2000 });
        } catch (err) {
            console.error("Photo upload error:", err);
            toast.update(toastId, { render: `Gagal mengunggah foto: ${err.message}`, type: "error", isLoading: false, autoClose: 3000 });
        } finally {
            setIsUploadingPhoto(false);
            e.target.value = null;
        }
    };

    const handleRemoveTempPhoto = (rowIdx, photoIdx) => {
        setParsedRows(prev => {
            const next = [...prev];
            const nextPhotos = [...next[rowIdx].photos];
            nextPhotos.splice(photoIdx, 1);
            next[rowIdx] = { ...next[rowIdx], photos: nextPhotos };
            return next;
        });
        toast.success("Foto dihapus dari draft.");
    };

    const applyFilters = () => {
        setIsFiltered(true);
        setPagination(prev => {
            if (prev.page !== 1) {
                return { ...prev, page: 1 };
            }
            fetchRambu(1, prev.pageSize, { ...filterValues, search: searchTerm });
            return prev;
        });
        setIsFilterModalOpen(false);
    };

    const resetFilters = () => {
        setIsFiltered(false);
        const defaults = {
            prov_id: !isSuperadmin && userProvId ? String(userProvId) : '',
            city_id: !isSuperadmin && userCityId ? String(userCityId) : '',
            district_id: '',
            subdistrict_id: '',
            categoryId: '',
            disasterTypeId: '',
            status: '',
            leafCount: ''
        };
        setFilterValues(defaults);
        setSearchTerm('');
        setPagination(prev => {
            if (prev.page !== 1) {
                return { ...prev, page: 1 };
            }
            fetchRambu(1, prev.pageSize, defaults);
            return prev;
        });
        setIsFilterModalOpen(false);
    };

    // Add Form Handlers
    const handleAddChange = (e) => {
        const { name, value } = e.target;
        setAddForm(prev => ({
            ...prev,
            [name]: value,
            // Cascading reset
            ...(name === 'prov_id' && { city_id: '', district_id: '', subdistrict_id: '' }),
            ...(name === 'city_id' && { district_id: '', subdistrict_id: '' }),
            ...(name === 'district_id' && { subdistrict_id: '' }),
        }));
    };

    const handleFileChange = (e) => {
        const files = Array.from(e.target.files);
        if (addFiles.length + files.length > 4) {
            alert("Maksimal 4 gambar diizinkan.");
            return;
        }
        
        const newFiles = files.map(file => ({
            file,
            preview: URL.createObjectURL(file)
        }));
        
        setAddFiles(prev => [...prev, ...newFiles]);
        e.target.value = null; // Reset input
    };

    //handle change status
    const handleChangeStatus = async (id, status) => {
        try {
            await updateRambuStatus(id, status, { ...filterValues, search: searchTerm });
            // berikan informasi dengan hint message bahwa status berhasil diubah
            //toast.success("Status berhasil diubah");
            toast.success("Status berhasil diubah", { autoClose: 2000 });
        } catch (err) {
            console.error("Error updating Rambu status:", err);
            toast.error("Gagal mengubah status", { autoClose: 2000 });
        }
    };


    // Auto-fill Location Effect
    const lastGeocodedAddCoords = useRef({ lat: '', lng: '' });
    useEffect(() => {
        const { lat, lng } = addForm;
        if (lat && lng && !pendingLocation && (lastGeocodedAddCoords.current.lat !== lat || lastGeocodedAddCoords.current.lng !== lng)) { // Only trigger if coordinates changed
            const timer = setTimeout(async () => {
                try {
                    lastGeocodedAddCoords.current = { lat, lng };
                    const result = await getGeografis(lat, lng);
                    console.log("Geografis Result:", result);
                    if (result) {
                        // Assuming result structure: { province: "...", city: "...", district: "...", village: "..." }
                        // Need to verify exact keys from API response, typically consistent with geografis lib
                        const provName = result.province;
                        const cityName = result.city; 
                        const districtName = result.district;
                        const subdistrictName = result.village;

                        // Match Province
                        const matchedProv = addProvOptions.find(opt => opt.label.toLowerCase() === provName.toLowerCase());
                        
                        if (matchedProv) {
                            setAddForm(prev => ({ ...prev, prov_id: matchedProv.value }));
                            // Queue the rest
                            setPendingLocation({ 
                                city: cityName, 
                                district: districtName, 
                                subdistrict: subdistrictName 
                            });
                        } else {
                            alert(`Data Wilayah Tidak Sesuai: Provinsi "${provName}" tidak ditemukan di database.`);
                        }
                    }
                } catch (e) {
                    console.error("Geografis error", e);
                }
            }, 1000); // Debounce 1s
            return () => clearTimeout(timer);
        }
    }, [addForm.lat, addForm.lng, getGeografis, addProvOptions]);

    // Pending Location Processor: City
    useEffect(() => {
        if (pendingLocation?.city && addCityOptions.length > 0) {
            const matchedCity = addCityOptions.find(opt => opt.label.toLowerCase() === pendingLocation.city.toLowerCase());
            if (matchedCity) {
                setAddForm(prev => ({ ...prev, city_id: matchedCity.value }));
                setPendingLocation(prev => ({ ...prev, city: null })); // Mark handled
            } else {
                 alert(`Data Wilayah Tidak Sesuai: Kota/Kabupaten "${pendingLocation.city}" tidak ditemukan di database.`);
                 setPendingLocation(null); // Stop chain
            }
        }
    }, [addCityOptions, pendingLocation]);

    // Pending Location Processor: District
    useEffect(() => {
        if (pendingLocation?.district && !pendingLocation.city && addDistrictOptions.length > 0) {
             const matchedDistrict = addDistrictOptions.find(opt => opt.label.toLowerCase() === pendingLocation.district.toLowerCase());
             if (matchedDistrict) {
                 setAddForm(prev => ({ ...prev, district_id: matchedDistrict.value }));
                 setPendingLocation(prev => ({ ...prev, district: null }));
             } else {
                 alert(`Data Wilayah Tidak Sesuai: Kecamatan "${pendingLocation.district}" tidak ditemukan di database.`);
                 setPendingLocation(null);
             }
        }
    }, [addDistrictOptions, pendingLocation]);

    // Pending Location Processor: Subdistrict
    useEffect(() => {
        if (pendingLocation?.subdistrict && !pendingLocation.district && addSubdistrictOptions.length > 0) {
            const matchedSub = addSubdistrictOptions.find(opt => opt.label.toLowerCase() === pendingLocation.subdistrict.toLowerCase());
             if (matchedSub) {
                 setAddForm(prev => ({ ...prev, subdistrict_id: matchedSub.value }));
                 setPendingLocation(null); // Done!
             } else {
                 alert(`Data Wilayah Tidak Sesuai: Kelurahan "${pendingLocation.subdistrict}" tidak ditemukan di database.`);
                 setPendingLocation(null);
             }
        }
    }, [addSubdistrictOptions, pendingLocation]);

    // Fetch all existing rambu coordinates for duplicate checking and leaf counting
    useEffect(() => {
        const loadExisting = async () => {
            try {
                const allItems = await fetchAllRambu();
                setExistingRambus(allItems || []);
            } catch (e) {
                console.error("Failed to load existing rambus:", e);
            }
        };
        loadExisting();
    }, [isAddModalOpen, isEditModalOpen, fetchAllRambu, rawData]);


    const removeFile = (index) => {
    // ...
        setAddFiles(prev => {
            const newFiles = [...prev];
            URL.revokeObjectURL(newFiles[index].preview); // Cleanup memory
            newFiles.splice(index, 1);
            return newFiles;
        });
    };

    const handleAddSubmit = async () => {
        if (!addFiles.length) {
            alert("Minimal 1 gambar wajib diunggah.");
            return;
        }
        if (!addForm.lat || !addForm.lng) {
            alert("Latitude dan Longitude wajib diisi.");
            return;
        }

        setIsSubmitting(true);
        try {
            // Validation: Make sure each leaf is filled out
            for (let i = 0; i < leaves.length; i++) {
                const leaf = leaves[i];
                if (!leaf.categoryId) {
                    alert(`Kategori Rambu untuk Daun #${i + 1} wajib dipilih.`);
                    setIsSubmitting(false);
                    return;
                }
                if (!leaf.disasterTypeId) {
                    alert(`Jenis Bencana untuk Daun #${i + 1} wajib dipilih.`);
                    setIsSubmitting(false);
                    return;
                }
            }

            const formData = new FormData();
            
            // Append all basic form fields except categoryId, disasterTypeId, description
            Object.keys(addForm).forEach(key => {
                if (key !== 'categoryId' && key !== 'disasterTypeId' && key !== 'description' && addForm[key]) {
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
            
            // Append files
            if (addFiles[0]) formData.append('photo_gps', addFiles[0].file);
            addFiles.slice(1).forEach((f, idx) => {
                formData.append(`photo_additional_${idx + 1}`, f.file);
            });

            await createRambu(formData);
            
            // Reset and Close
            setIsAddModalOpen(false);
            setAddForm({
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
                year: currentYear,
            });
            setAddFiles([]);
            setLeaves([{ categoryId: '', disasterTypeId: '' }]);
            alert("Rambu berhasil ditambahkan!");
        } catch (e) {
            console.error(e);
            alert("Gagal menambahkan rambu: " + e.message);
        } finally {
            setIsSubmitting(false);
        }
    };

    // ===========================
    // EDIT HANDLERS
    // ===========================
    const handleDeleteClick = (id) => {
        setRambuToDeleteId(id);
        setIsDeleteModalOpen(true);
    };

    const handleConfirmDelete = async (type) => {
        if (!rambuToDeleteId) return;
        try {
            if (type === 'permanent') {
                await deleteRambu(rambuToDeleteId, { ...filterValues, search: searchTerm });
            } else {
                await deleteTrashRambu(rambuToDeleteId, { ...filterValues, search: searchTerm });
            }
            setIsDeleteModalOpen(false);
        } catch (e) {
             console.error("Delete error:", e);
             alert("Gagal menghapus data.");
        }
    };

    const handleShowLeaves = async (lat, lng) => {
        try {
            const latStr = formatCoord(lat);
            const lngStr = formatCoord(lng);
            
            let allItems = existingRambus;
            if (!allItems || allItems.length === 0) {
                allItems = await fetchAllRambu();
                setExistingRambus(allItems || []);
            }
            
            const matched = (allItems || []).filter(er => 
                formatCoord(er.lat) === latStr && 
                formatCoord(er.lng) === lngStr
            );
            
            // Expand virtual leaves
            const expandedMatched = [];
            matched.forEach(item => {
                // Primary Leaf
                expandedMatched.push({
                    id: item.id,
                    categoryName: item.categoryName,
                    disasterTypeName: item.disasterTypeName,
                    status: item.status,
                    year: item.year || (item.RambuProps?.[0]?.year) || '-',
                    lat: item.lat,
                    lng: item.lng,
                    cityName: item.cityName,
                    provinceName: item.provinceName
                });
                
                // Extra Leaves from Description JSON
                const parsed = parseDescription(item.description);
                if (parsed.extraLeaves && parsed.extraLeaves.length > 0) {
                    parsed.extraLeaves.forEach((extraLeaf, idx) => {
                        const catOpt = categoryOptions.find(opt => Number(opt.value) === Number(extraLeaf.categoryId));
                        const disOpt = disasterTypeOptions.find(opt => Number(opt.value) === Number(extraLeaf.disasterTypeId));
                        
                        expandedMatched.push({
                            id: `${item.id}-extra-${idx}`,
                            categoryName: catOpt ? catOpt.label : `Kategori #${extraLeaf.categoryId}`,
                            disasterTypeName: disOpt ? disOpt.label : `Bencana #${extraLeaf.disasterTypeId}`,
                            status: item.status,
                            year: item.year || (item.RambuProps?.[0]?.year) || '-',
                            lat: item.lat,
                            lng: item.lng,
                            cityName: item.cityName,
                            provinceName: item.provinceName
                        });
                    });
                }
            });
            
            setActiveLeaves(expandedMatched);
            setIsLeavesModalOpen(true);
        } catch (e) {
            console.error("Failed to load leaves:", e);
        }
    };

    const handleDetailClick = async (id) => {
        setDetailData(null);
        setIsDetailModalOpen(true);
        try {
            const detail = await detailRambu(id);
            //console.log(detail);
            if (detail) {
                setDetailData(detail);
            }
        } catch (e) {
            console.error("Failed to fetch detail", e);
        }
    };

    const handleEditClick = async (id) => {
        setCurrentRambuId(id);
        setIsEditModalOpen(true);
        try {
            const detail = await getRambuForEdit(id);
            //console.log("Detail", JSON.stringify(detail));
            if(detail) {
                const parsedDesc = parseDescription(detail.description);
                // Map detail to form
                setEditForm({
                    categoryId: detail.categoryId || '',
                    description: parsedDesc.text || '',  
                    lat: detail.lat || '',
                    lng: detail.lng || '',
                    prov_id: detail.prov_id || '',
                    city_id: detail.city_id || '',
                    district_id: detail.district_id || '',
                    subdistrict_id: detail.subdistrict_id || '',
                    disasterTypeId: detail.disasterTypeId || '',
                    // RambuProps Mapping
                    model_id: detail.RambuProps?.[0]?.model || '',
                    cost_id: detail.RambuProps?.[0]?.cost_id || '',
                    year: detail.RambuProps?.[0]?.year ? (detail.RambuProps[0].year === 'undefined' ? currentYear : detail.RambuProps[0].year) : currentYear,
                });

                // Populate editLeaves state
                const primaryLeaf = {
                    categoryId: detail.categoryId || '',
                    disasterTypeId: detail.disasterTypeId || ''
                };
                setEditLeaves([primaryLeaf, ...(parsedDesc.extraLeaves || [])]);
                
                // If detail returns formatted names but we need IDs, we are in trouble.
                // Checking backend `rambu-detail`: 
                // `model: ...?.name`
                // It does NOT return the ID.
                // We MUST use `/rambu/:id` for editing.
                
                setExistingPhotos(detail.photos || []);
                setEditFiles([]);
                setDeletePhotoIds([]);
                setInitialEditValues({
                    lat: detail.lat || '',
                    lng: detail.lng || ''
                });
            }
        } catch(e) {
            console.error(e);
            alert("Gagal mengambil data rambu.");
            setIsEditModalOpen(false); // Close if fail
        }
    };

    const handleEditChange = (e) => {
        const { name, value } = e.target;
        setEditForm(prev => {
            const newState = {
                ...prev,
                [name]: value,
                 // Cascading reset
                ...(name === 'prov_id' && { city_id: '', district_id: '', subdistrict_id: '' }),
                ...(name === 'city_id' && { district_id: '', subdistrict_id: '' }),
                ...(name === 'district_id' && { subdistrict_id: '' }),
            };
            
            // Warning Logic for Location vs GPS
            if (['prov_id', 'city_id', 'district_id', 'subdistrict_id'].includes(name)) {
                // If user changes location, check if it matches current GPS suggestion?
                // This is hard without re-running GPS.
                // Implement simple warning:
                // "Perubahan wilayah manual mungkin tidak sesuai dengan koordinat Lat/Long yang ada."
                // Use a toast or just let the user be?
                // User requirement: "Infokan bahwa wilayah yang diubah bisa saja diluar dari lat dan long yang diisi"
                // We can use a transient UI state or alert.
                // `alert` is annoying on every change. Maybe a text helper?
            }
            return newState;
        });
        
        if (['prov_id', 'city_id', 'district_id', 'subdistrict_id'].includes(name) && editForm.lat && editForm.lng) {
            // Show toast or subtle warning? User asked to "infokan". 
            // I'll add a helper text dynamically in the UI.
        }
    };

    const handleEditFileChange = (e) => {
        const files = Array.from(e.target.files);
        const totalCurrent = existingPhotos.length - deletePhotoIds.length + editFiles.length + files.length;
        
        if (totalCurrent > 4) {
             alert("Maksimal 4 gambar diizinkan (termasuk foto lama).");
             return;
        }

        const newFiles = files.map(file => ({
            file,
            preview: URL.createObjectURL(file)
        }));
        
        setEditFiles(prev => [...prev, ...newFiles]);
        e.target.value = null;
    };

    const removeEditFile = (index) => {
        setEditFiles(prev => {
            const newFiles = [...prev];
            URL.revokeObjectURL(newFiles[index].preview);
            newFiles.splice(index, 1);
            return newFiles;
        });
    };

    const removeExistingPhoto = (photoId) => {
         // Check if this is the GPS photo (type === 1 or mapped value)? Backend handles type.
         // Just mark for deletion.
         setDeletePhotoIds(prev => [...prev, photoId]);
    };

    const activeExistingPhotos = existingPhotos.filter(p => !deletePhotoIds.includes(p.id));

    const handleEditSubmit = async () => {
         const totalPhotos = activeExistingPhotos.length + editFiles.length;
         if (totalPhotos < 1) {
             alert("Minimal 1 gambar wajib ada (foto lama atau baru).");
             return;
         }

         // Validation: Make sure each edit leaf is filled out
         for (let i = 0; i < editLeaves.length; i++) {
             const leaf = editLeaves[i];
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
            
            // Append basic fields EXCEPT categoryId, disasterTypeId, description
            Object.keys(editForm).forEach(key => {
                if (key !== 'categoryId' && key !== 'disasterTypeId' && key !== 'description' && editForm[key] !== null && editForm[key] !== undefined) {
                    formData.append(key, editForm[key]);
                }
            });

            // Set primary leaf directly
            formData.append('categoryId', editLeaves[0].categoryId);
            formData.append('disasterTypeId', editLeaves[0].disasterTypeId);

            // Extra leaves serialization
            let descriptionVal = editForm.description || '';
            if (editLeaves.length > 1) {
                const extraLeaves = editLeaves.slice(1).map(leaf => ({
                    categoryId: Number(leaf.categoryId),
                    disasterTypeId: Number(leaf.disasterTypeId)
                }));
                descriptionVal = JSON.stringify({
                    text: editForm.description || '',
                    extraLeaves: extraLeaves
                });
            }
            formData.append('description', descriptionVal);

            // Append delete IDs
            if (deletePhotoIds.length) {
                formData.append('deletePhotoIds', JSON.stringify(deletePhotoIds));
            }

            // Append NEW files
            // Logic: if we have new files, they are "additional" unless we specifically want to replace GPS.
            // Simplified: All new files are appended. Backend types them.
            // If the user removed the OLD GPS photo (type 'gps'), the first NEW photo should probably become GPS?
            // Backend `rambu.ts` logic: 
            // `gpsFile = files["photo_gps"]`
            // `additionalFiles = ... photo_additional_N`
            // If `photo_gps` is sent, it replaces old GPS.
            // WE NEED TO DECIDE WHICH NEW FILE IS GPS.
            // UI doesn't explicitly distinguish "This upload is GPS".
            // Assumption: If existing GPS photo is DELETED, the first NEW file is GPS.
            // How to know if existing GPS is deleted? Check `deletePhotoIds` against `existingPhotos` types.
            // This is complex. 
            // Simplification: Send all new files as `photo_additional` UNLESS we allow user to pick GPS.
            // OR: Just send them as `photo_additional_X` and let backend handle?
            // NO, `photo_gps` is required if no GPS photo exists.
            
            // Backend logic: `if (gpsFile?.buf?.length) ... replace ...`
            
            // Let's send the FIRST new file as `photo_gps` ONLY IF we want to replace it?
            // Or just send everything as keys the backend understands.
            
            // Strategy:
            // 1. If user deleted the GPS photo, map first new file to `photo_gps`.
            // 2. Else, map all new files to `photo_additional`.
            
            // We need to know which existing photo is GPS. Usually type 'gps' or similar.
            // `existingPhotos` objects have `type`. 
            // Let's check backend `photoTypeMap`. 
            // Assuming we don't track types in frontend perfectly, let's just use `photo_additional` for all new files unless we are sure.
            // Actually, `updateRambu` backend handles `photo_gps` replacement if provided.
            // Let's send `photo_additional` by default.
            
            editFiles.forEach((f, i) => {
                formData.append(`photo_additional_${i + 1}`, f.file);
            });

            await updateRambu(currentRambuId, formData, { ...filterValues, search: searchTerm });
            
            setIsEditModalOpen(false);
            alert("Rambu berhasil diperbarui!");
        } catch (e) {
            console.error(e);
            alert("Gagal memperbarui rambu: " + e.message);
        } finally {
            setIsSubmitting(false);
        }
    };

    // Edit Auto-Fill Location
    const lastGeocodedEditCoords = useRef({ lat: '', lng: '' });
    useEffect(() => {
        const { lat, lng } = editForm;

        // Skip if values match initial DB values (prevent auto-overwrite on load)
        if (lat === initialEditValues.lat && lng === initialEditValues.lng) {
            return;
        }

        // Only auto-fill if lat/lng changed AND we are editing (modal open)
        // We need to avoid overwriting existing data on initial load.
        // `pendingEditLocation` approach?
        if (isEditModalOpen && lat && lng && !pendingEditLocation && (lastGeocodedEditCoords.current.lat !== lat || lastGeocodedEditCoords.current.lng !== lng)) {
             lastGeocodedEditCoords.current = { lat, lng };
             const timer = setTimeout(async () => {
                 // Check if lat/lng are different from original? 
                 // Assuming user is typing.
                 // We execute geocoding.
                 try {
                     const result = await getGeografis(lat, lng);
                     if (result) {
                         const provName = result.province;
                         const matchedProv = editProvOptions.find(opt => opt.label.toLowerCase() === provName?.toLowerCase());
                         
                         if(matchedProv) {
                             // Only update if DIFFERENT?
                             // User wants: "aktifkan useGeografis. apabila user melakukan perubahan pada lat dan long."
                             setEditForm(prev => ({ ...prev, prov_id: matchedProv.value }));
                             setPendingEditLocation({ 
                                city: result.city, 
                                district: result.district, 
                                subdistrict: result.village 
                            });
                         }
                     }
                 } catch(e) { console.error(e); }
             }, 1000);
             return () => clearTimeout(timer);
        }
    }, [editForm.lat, editForm.lng, isEditModalOpen, getGeografis, editProvOptions, initialEditValues]);

    //handle export to excel, download excel with or without filter
    const handleExportToExcel = async () => {
        try {
            // 1. Fetch ALL data (IDs) based on current filters (if any)
            // Assuming we want to export what's currently "filtered" but ALL pages.
            // If filters are active (search, category, etc.), pass them.
            // Currently `filters` state is not fully exposed here, but `useRambu` uses `queryParams`.
            // We need to pass the SAME filters as the table.
            
            // We need to capture the current filters.
            // The table uses `columnFilters` and `globalFilter`.
            // Server-side filtering in `fetchRambu` accepts a `filters` object.
            // But `fetchRambu` is called inside `useEffect` or `handlePaginationChange`.
            // `ListRambu` doesn't seem to store the *current* filter object in a single state variable efficiently accessible here, 
            // except maybe we can assume exporting *everything* if no complex filter logic is easily matching.
            // However, `fetchAllRambu` accepts filters.
            
            // Simplified: Just export ALL for now, or assume filters are passed if available.
            // If user wants filtered export, we'd need to lift filter state. 
            // Let's assume export ALL for now as requested "menampilkan semua field data", 
            // or we use the `filters` from `handleFilterSubmit` if you have one?
            // `handlePaginationChange` uses `setPagination`.
            
            // Let's just fetch ALL active rambu (status != trash maybe?).
            // `fetchAllRambu` defaults to all.
            
            
            const toastId = toast.loading("Sedang mengambil data...");
            
            const allList = await fetchAllRambu({ ...filterValues, search: searchTerm }); // Pass current filters and search
            
            if (!allList || allList.length === 0) {
                toast.update(toastId, { render: "Tidak ada data untuk diexport", type: "warning", isLoading: false, autoClose: 3000 });
                return;
            }

            toast.update(toastId, { render: `Mengunduh detail untuk ${allList.length} data...`, type: "info", isLoading: true });

            // 2. Fetch DETAILS for each item
            // Using Promise.all with concurrency limit? 
            // For simplicity, Promise.all (might be heavy if 1000 items). 
            // Let's do batches of 10 or 20.
            
            const detailData = [];
            const chunkSize = 5; // Conservative chunk size
            for (let i = 0; i < allList.length; i += chunkSize) {
                const chunk = allList.slice(i, i + chunkSize);
                const chunkResults = await Promise.all(
                    chunk.map(async (item) => {
                         try {
                             return await detailRambu(item.id);
                         } catch (e) {
                             console.error(`Failed to export item ${item.id}`, e);
                             return null;
                         }
                    })
                );
                detailData.push(...chunkResults.filter(r => r !== null));
                
                // Optional progress update
                // toast.update(toastId, { render: `Mengunduh... ${Math.min(i + chunkSize, allList.length)} / ${allList.length}` });
            }

            // 3. Format for Excel
            const exportSheet = detailData.map(item => ({
                'ID': item.id,
                'Nama': item.name,
                'Deskripsi': item.description,
                'Status': item.status,
                'Kategori': item.categoryName,
                'Jenis Bencana': item.disasterTypeName,
                'Provinsi': item.provinceName,
                'Kota/Kab': item.cityName,
                'Kecamatan': item.districtName,
                'Kelurahan/Desa': item.subdistrictName,
                'Latitude': item.lat,
                'Longitude': item.lng,
                'Model': item.model,
                'Sumber Dana': item.costsource,
                'Tahun': item.year,
                'Simulasi': item.isSimulation ? 'Ya' : 'Tidak',
                'Tanggal Input': new Date(item.createdAt).toLocaleDateString('id-ID'),
                // Add more fields if needed
            }));

            const wb = XLSX.utils.book_new();
            const ws = XLSX.utils.json_to_sheet(exportSheet);
            XLSX.utils.book_append_sheet(wb, ws, "Data Rambu");
            
            XLSX.writeFile(wb, "Data_Rambu_Detail.xlsx");
            
            toast.update(toastId, { render: "Export berhasil!", type: "success", isLoading: false, autoClose: 3000 });

        } catch (e) {
            console.error(e);
            toast.dismiss();
            toast.error("Gagal melakukan export excel");
        }
    };

    // Pending Edit Location Processor (Chain)
    useEffect(() => {
        if (pendingEditLocation?.city && editCityOptions.length > 0) {
            const matchedCity = editCityOptions.find(opt => opt.label.toLowerCase() === pendingEditLocation.city.toLowerCase());
            if (matchedCity) {
                setEditForm(prev => ({ ...prev, city_id: matchedCity.value }));
                setPendingEditLocation(prev => ({ ...prev, city: null }));
            }
        }
    }, [editCityOptions, pendingEditLocation]);
    
    useEffect(() => {
        if (pendingEditLocation?.district && !pendingEditLocation.city && editDistrictOptions.length > 0) {
            const matched = editDistrictOptions.find(opt => opt.label.toLowerCase() === pendingEditLocation.district.toLowerCase());
            if (matched) {
                setEditForm(prev => ({ ...prev, district_id: matched.value }));
                setPendingEditLocation(prev => ({ ...prev, district: null }));
            }
        }
    }, [editDistrictOptions, pendingEditLocation]);

    useEffect(() => {
         if (pendingEditLocation?.subdistrict && !pendingEditLocation.district && editSubdistrictOptions.length > 0) {
            const matched = editSubdistrictOptions.find(opt => opt.label.toLowerCase() === pendingEditLocation.subdistrict.toLowerCase());
            if (matched) {
                setEditForm(prev => ({ ...prev, subdistrict_id: matched.value }));
                setPendingEditLocation(null);
            }
        }
    }, [editSubdistrictOptions, pendingEditLocation]);



    const getStatusStyles = (status) => {
        switch (status) {
            case 'published': 
                return {
                    backgroundColor: '#e6f4ea',
                    color: '#137333',
                    borderColor: '#ceead6'
                };
            case 'draft': 
                return {
                    backgroundColor: '#f1f3f4',
                    color: '#3c4043',
                    borderColor: '#dadce0'
                };
            case 'rusak': 
                return {
                    backgroundColor: '#fef7e0',
                    color: '#b06000',
                    borderColor: '#feebc8'
                };
            case 'hilang': 
                return {
                    backgroundColor: '#fce8e6',
                    color: '#c5221f',
                    borderColor: '#fad2cf'
                };
            case 'simulation': 
                return {
                    backgroundColor: '#f3e8fd',
                    color: '#681da8',
                    borderColor: '#ebd4fc'
                };
            default: 
                return {
                    backgroundColor: '#e8f0fe',
                    color: '#1a73e8',
                    borderColor: '#d2e3fc'
                };
        }
    };

    const getStatusColor = (status) => {
        switch (status) {
            case 'published': return 'bg-green-100 text-green-700 border-green-200';
            case 'draft': return 'bg-gray-100 text-gray-700 border-gray-200';
            case 'rusak': return 'bg-yellow-100 text-yellow-700 border-yellow-200';
            case 'hilang': return 'bg-red-100 text-red-700 border-red-200';
            case 'simulation': return 'bg-purple-100 text-purple-700 border-purple-200';
            default: return 'bg-blue-100 text-blue-700 border-blue-200';
        }
    };

    const columns = useMemo(
        () => [
            {
                header: "No",
                id: "no",
                enableColumnFilter: false,
                cell: (cellProps) => {
                    const item = cellProps.row.original;
                    const isExcel = item.inputBy === 2 || (item.description && item.description.startsWith('Import Rambu'));
                    const num = (pagination.page - 1) * pagination.pageSize + cellProps.row.index + 1;
                    return (
                        <div className="d-flex align-items-center gap-1.5">
                            <span className="text-muted fw-semibold" style={{ minWidth: '18px' }}>{num}</span>
                            {isExcel && (
                                <span 
                                    className="d-inline-flex align-items-center justify-content-center rounded bg-success bg-opacity-10 text-success border border-success border-opacity-25"
                                    style={{ 
                                        width: '18px', 
                                        height: '18px',
                                        fontSize: '9px',
                                        cursor: 'help'
                                    }}
                                    title="Diinput via Excel"
                                >
                                    <i className="fas fa-file-excel" style={{ fontSize: '9px' }}></i>
                                </span>
                            )}
                        </div>
                    );
                },
            },
            {
                header: "Kategori",
                accessorKey: "categoryName",
                enableColumnFilter: false,
                cell: (cellProps) => {
                    const item = cellProps.row.original;
                    const latStr = formatCoord(item.lat);
                    const lngStr = formatCoord(item.lng);
                    const parsedDesc = parseDescription(item.description);
                    let leafCount = 1;
                    if (parsedDesc.extraLeaves && parsedDesc.extraLeaves.length > 0) {
                        leafCount = 1 + parsedDesc.extraLeaves.length;
                    } else {
                        leafCount = (existingRambus && existingRambus.length > 0)
                            ? existingRambus.filter(er => formatCoord(er.lat) === latStr && formatCoord(er.lng) === lngStr).length
                            : 1;
                    }

                    return (
                        <div className="whitespace-normal break-words text-sm" style={{ minWidth: '150px' }}>
                            <div className="d-flex align-items-center flex-wrap gap-1">
                                <span className="fw-semibold text-dark">{cellProps.getValue()}</span>
                                {leafCount > 1 && (
                                    <span 
                                        className="d-inline-flex align-items-center badge bg-primary text-white rounded-pill px-2 py-0.5 cursor-pointer align-middle"
                                        style={{ fontSize: '9px', fontWeight: 'bold', gap: '3px' }}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            handleShowLeaves(item.lat, item.lng);
                                        }}
                                        title="Rambu memiliki beberapa daun. Klik untuk melihat detail daun."
                                    >
                                        <i className="fas fa-layer-group" style={{ fontSize: '8px' }}></i>
                                        {leafCount} Daun
                                    </span>
                                )}
                            </div>
                            <div className="text-orange-500 font-semibold text-xs mt-1">
                                {item.lat && item.lng ? 
                                    `${parseFloat(item.lat).toFixed(5)}, ${parseFloat(item.lng).toFixed(5)}` : 
                                    ''}
                            </div>
                        </div>
                    );
                }
            },
            {
                header: "Jenis Bencana",
                accessorKey: "disasterTypeName",
                enableColumnFilter: false,
                cell: (cellProps) => (
                    <div className="whitespace-normal break-words w-24">
                         {cellProps.getValue()}
                    </div>
                )
            },
            {
                header: "Wilayah",
                accessorKey: "districtName",
                enableColumnFilter: false,
                cell: (cellProps) => {
                    const row = cellProps.row.original;
                    const prov = row.provinceName || '';
                    const city = row.cityName || '';
                    const dist = row.districtName || '';
                    const subdist = row.subdistrictName || '';

                    return (
                        <div className="text-sm whitespace-normal" style={{ minWidth: '150px', lineHeight: '1.3' }}>
                            <div className="fw-semibold text-dark" style={{ fontSize: '12px' }}>
                                {city || '-'}
                            </div>
                            <div className="text-muted" style={{ fontSize: '11px', marginTop: '1px' }}>
                                {prov || '-'}
                            </div>
                            {(dist || subdist) && (
                                <div className="text-secondary mt-1" style={{ fontSize: '10.5px', borderTop: '1px dashed #eee', paddingTop: '2px' }}>
                                    <i className="mdi mdi-map-marker-outline text-muted me-1"></i>
                                    {dist ? `Kec. ${dist}` : ''}{subdist ? ` / ${subdist}` : ''}
                                </div>
                            )}
                        </div>
                    );
                }
            },                   
            {
                header: "Foto Rambu",
                accessorKey: "photosCount",
                enableColumnFilter: false,
                cell: (cellProps) => {
                    const count = cellProps.row.original.photosCount || 0;
                    const hasPhotos = count > 0;
                    return (
                        <div className="d-flex align-items-center">
                            {hasPhotos ? (
                                <span 
                                    className="d-inline-flex align-items-center gap-1 shadow-sm"
                                    style={{
                                        backgroundColor: '#e6f4ea',
                                        color: '#137333',
                                        borderColor: '#ceead6',
                                        borderWidth: '1px',
                                        borderStyle: 'solid',
                                        fontSize: '11px',
                                        fontWeight: '600',
                                        padding: '4px 10px',
                                        borderRadius: '20px'
                                    }}
                                >
                                    <i className="fas fa-camera text-success me-1"></i>
                                    {count} Foto
                                </span>
                            ) : (
                                <span 
                                    className="d-inline-flex align-items-center gap-1 shadow-sm"
                                    style={{
                                        backgroundColor: '#fce8e6',
                                        color: '#c5221f',
                                        borderColor: '#fad2cf',
                                        borderWidth: '1px',
                                        borderStyle: 'solid',
                                        fontSize: '11px',
                                        fontWeight: '600',
                                        padding: '4px 10px',
                                        borderRadius: '20px'
                                    }}
                                >
                                    <i className="fas fa-exclamation-circle text-danger me-1"></i>
                                    Belum Ada Foto
                                </span>
                            )}
                        </div>
                    );
                }
            },
            {
                header: "Status",
                accessorKey: "status",
                enableColumnFilter: false,
                cell: (cellProps) => {
                  const item = cellProps.row.original;
                  const isSim = item.status === 'simulation' || item.isSimulation;
                  const currentStatus = isSim ? 'simulation' : (item.status || 'draft');
                  const styles = getStatusStyles(currentStatus);
                  return (
                    <div className="position-relative d-inline-block" style={{ width: '120px' }}>
                        <select
                          value={currentStatus}
                          onChange={(e) => handleChangeStatus(item.id, e.target.value)}
                          className="form-select form-select-sm text-xs font-semibold py-1 px-3 pe-4 rounded-pill shadow-sm transition-all cursor-pointer"
                          onClick={(e) => e.stopPropagation()}
                          style={{
                              appearance: 'none',
                              WebkitAppearance: 'none',
                              MozAppearance: 'none',
                              backgroundColor: styles.backgroundColor,
                              color: styles.color,
                              borderColor: styles.borderColor,
                              fontSize: '11px',
                              fontWeight: '600',
                              outline: 'none',
                              borderWidth: '1px',
                              borderStyle: 'solid',
                              height: '26px',
                              lineHeight: '1.2',
                              paddingRight: '22px'
                          }}
                        >
                          {statusOptions.map((opt) => (
                            <option key={opt} value={opt} className="bg-white text-dark py-2">
                              {opt === 'simulation' ? 'Simulasi' : opt.toUpperCase()}
                            </option>
                          ))}
                        </select>
                        <span 
                            className={`position-absolute rounded-circle ${isSim ? 'animate-pulse' : ''}`} 
                            style={{ 
                                width: '6px', 
                                height: '6px', 
                                top: '50%', 
                                right: '12px', 
                                transform: 'translateY(-50%)', 
                                backgroundColor: isSim ? '#a855f7' : (currentStatus === 'published' ? '#10b981' : (currentStatus === 'rusak' ? '#f59e0b' : (currentStatus === 'hilang' ? '#ef4444' : '#64748b'))),
                                pointerEvents: 'none'
                            }}
                        />
                    </div>
                  );
                }
            },
            {
                header: "Tanggal Input",
                accessorKey: "createdAt",
                enableColumnFilter: false,
                cell: (cellProps) => (
                    <div className="w-28 whitespace-normal break-words text-sm" title={cellProps.getValue()}>
                        {/* {cellProps.getValue()} */}
                        {/* buat DD-MM-YYYY */}
                        {new Date(cellProps.getValue()).toLocaleDateString('id-ID')}
                    </div>
                )
            },
            {
                header: "Aksi",
                id: "action",
                enableColumnFilter: false,
                cell: (cellProps) => {
                    return (
                        <div className="d-flex align-items-center justify-content-end gap-1.5 whitespace-nowrap">
                            <button 
                                title="Detail" 
                                className="btn btn-sm btn-light border rounded-circle d-flex align-items-center justify-content-center transition-all shadow-sm" 
                                style={{ width: '32px', height: '32px', padding: 0 }}
                                onClick={() => handleDetailClick(cellProps.row.original.id)}
                                onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.08)'}
                                onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}
                            >
                                <i className="fas fa-info-circle text-primary" style={{ fontSize: '13px' }}></i>
                            </button>
                            <button 
                                title="Edit" 
                                className="btn btn-sm btn-light border rounded-circle d-flex align-items-center justify-content-center transition-all shadow-sm" 
                                style={{ width: '32px', height: '32px', padding: 0 }}
                                onClick={() => handleEditClick(cellProps.row.original.id)}
                                onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.08)'}
                                onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}
                            >
                                <i className="fas fa-edit text-warning" style={{ fontSize: '13px' }}></i>
                            </button>
                            <button 
                                title="Hapus" 
                                className="btn btn-sm btn-light border rounded-circle d-flex align-items-center justify-content-center transition-all shadow-sm" 
                                style={{ width: '32px', height: '32px', padding: 0 }}
                                onClick={() => handleDeleteClick(cellProps.row.original.id)}
                                onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.08)'}
                                onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1)'}
                            >
                                <i className="fas fa-trash-alt text-danger" style={{ fontSize: '13px' }}></i>
                            </button>
                        </div>
                    );
                }
            },
        ],
        [deleteRambu, updateRambu, pagination]
    );
    

    //meta title
    document.title = "Daftar Rambu | Manajemen Rambu Bencana";

    return (
        <div className="page-content">
            <div className="container-fluid">
                <Breadcrumbs title="Rambu" breadcrumbItem="Daftar Rambu" />

                {/* Highly Visible Public Reports Notification Banner */}
                {!isSuperadmin && pendingReportsCount > 0 && (
                    <Alert color="warning" className="border-0 shadow-sm rounded-4 mb-4 d-flex align-items-center justify-content-between p-4" style={{ background: 'linear-gradient(135deg, #fffbeb, #fef3c7)', borderLeft: '5px solid #d97706', borderRadius: '12px' }}>
                        <div className="d-flex align-items-center gap-3">
                            <div className="rounded-circle bg-white p-2 d-flex align-items-center justify-content-center" style={{ width: '40px', height: '40px', borderRadius: '50%', boxShadow: '0 2px 4px rgba(0,0,0,0.05)' }}>
                                <AlertTriangle size={20} className="text-warning animate-pulse" />
                            </div>
                            <div>
                                <h6 className="mb-1 text-warning-emphasis fw-bold" style={{ fontSize: '0.95rem', color: '#854d0e' }}>Laporan Baru Dari Masyarakat!</h6>
                                <p className="mb-0 text-muted" style={{ fontSize: '0.85rem' }}>
                                    Terdapat <strong>{pendingReportsCount} laporan rambu bencana baru</strong> di wilayah Anda yang menunggu pengecekan & validasi lapangan.
                                </p>
                            </div>
                        </div>
                        <Button 
                            color="warning" 
                            className="btn btn-sm rounded-pill px-4 fw-bold border-0 shadow-sm transition-all"
                            onClick={() => window.location.href = '/list-laporan'}
                            style={{ background: '#d97706', color: '#fff', fontWeight: '700' }}
                        >
                            Tindak Lanjuti
                        </Button>
                    </Alert>
                )}

                {/* Premium Dashboard Stat Cards */}
                <Row className="mb-4">
                    <Col xl={3} md={6}>
                        <Card className="mini-stats-wid border-0 shadow-sm rounded-4 overflow-hidden transition-all" style={{ background: 'linear-gradient(135deg, #eff6ff, #dbeafe)', borderRadius: '12px' }}>
                            <CardBody className="p-4">
                                <div className="d-flex align-items-center justify-content-between">
                                    <div>
                                        <p className="text-muted fw-bold mb-1" style={{ fontSize: '0.8rem', letterSpacing: '0.05em', textTransform: 'uppercase' }}>Total Rambu</p>
                                        <h3 className="mb-0 text-primary fw-extrabold" style={{ fontWeight: '800' }}>{stats.total}</h3>
                                        <small className="text-primary-emphasis" style={{ fontSize: '0.75rem' }}>Rambu terdaftar di wilayah Anda</small>
                                    </div>
                                    <div className="avatar-md rounded-circle d-flex align-items-center justify-content-center bg-white shadow-sm" style={{ width: '48px', height: '48px', borderRadius: '50%' }}>
                                        <MapPin size={22} className="text-primary" />
                                    </div>
                                </div>
                            </CardBody>
                        </Card>
                    </Col>
                    
                    <Col xl={3} md={6}>
                        <Card className="mini-stats-wid border-0 shadow-sm rounded-4 overflow-hidden transition-all" style={{ background: 'linear-gradient(135deg, #fffbeb, #fef3c7)', borderRadius: '12px' }}>
                            <CardBody className="p-4">
                                <div className="d-flex align-items-center justify-content-between">
                                    <div>
                                        <p className="text-warning-emphasis fw-bold mb-1" style={{ fontSize: '0.8rem', letterSpacing: '0.05em', textTransform: 'uppercase' }}>Perlu Validasi</p>
                                        <h3 className="mb-0 text-warning fw-extrabold" style={{ fontWeight: '800' }}>{stats.draft}</h3>
                                        <small className="text-warning-emphasis" style={{ fontSize: '0.75rem' }}>Draft perlu dikonfirmasi lapangan</small>
                                    </div>
                                    <div className="avatar-md rounded-circle d-flex align-items-center justify-content-center bg-white shadow-sm" style={{ width: '48px', height: '48px', borderRadius: '50%' }}>
                                        <AlertTriangle size={22} className="text-warning" />
                                    </div>
                                </div>
                            </CardBody>
                        </Card>
                    </Col>

                    <Col xl={3} md={6}>
                        <Card className="mini-stats-wid border-0 shadow-sm rounded-4 overflow-hidden transition-all" style={{ background: 'linear-gradient(135deg, #f0fdf4, #dcfce7)', borderRadius: '12px' }}>
                            <CardBody className="p-4">
                                <div className="d-flex align-items-center justify-content-between">
                                    <div>
                                        <p className="text-success-emphasis fw-bold mb-1" style={{ fontSize: '0.8rem', letterSpacing: '0.05em', textTransform: 'uppercase' }}>Published</p>
                                        <h3 className="mb-0 text-success fw-extrabold" style={{ fontWeight: '800' }}>{stats.published}</h3>
                                        <small className="text-success-emphasis" style={{ fontSize: '0.75rem' }}>Aktif & terlihat oleh publik</small>
                                    </div>
                                    <div className="avatar-md rounded-circle d-flex align-items-center justify-content-center bg-white shadow-sm" style={{ width: '48px', height: '48px', borderRadius: '50%' }}>
                                        <CheckCircle size={22} className="text-success" />
                                    </div>
                                </div>
                            </CardBody>
                        </Card>
                    </Col>

                    <Col xl={3} md={6}>
                        <Card className="mini-stats-wid border-0 shadow-sm rounded-4 overflow-hidden transition-all" style={{ background: 'linear-gradient(135deg, #fef2f2, #fee2e2)', borderRadius: '12px' }}>
                            <CardBody className="p-4">
                                <div className="d-flex align-items-center justify-content-between">
                                    <div>
                                        <p className="text-danger-emphasis fw-bold mb-1" style={{ fontSize: '0.8rem', letterSpacing: '0.05em', textTransform: 'uppercase' }}>Bermasalah</p>
                                        <h3 className="mb-0 text-danger" style={{ fontWeight: '800' }}>{stats.rusak + stats.hilang}</h3>
                                        <small className="text-danger-emphasis" style={{ fontSize: '0.75rem' }}>Rambu rusak atau hilang</small>
                                    </div>
                                    <div className="avatar-md rounded-circle d-flex align-items-center justify-content-center bg-white shadow-sm" style={{ width: '48px', height: '48px', borderRadius: '50%' }}>
                                        <XCircle size={22} className="text-danger" />
                                    </div>
                                </div>
                            </CardBody>
                        </Card>
                    </Col>
                </Row>

                <TableContainer
                    columns={columns}
                    data={data || []}
                    isGlobalFilter={true}
                    globalFilterValue={searchTerm}
                    onGlobalFilterChangeProp={setSearchTerm}
                    isPagination={true}
                    SearchPlaceholder="Cari rambu..."
                    //search style width dikurangi                    
                    // pagination="pagination" // Keeping this or removing if it causes duplicates, likely a className
                    paginationWrapper='dataTables_paginate paging_simple_numbers'
                    isCustomPageSize={true}
                    manualPagination={true}
                    pageCount={pageCount}
                    totalRows={pagination.total}
                    paginationState={paginationState}
                    onPaginationChange={handlePaginationChange}
                    tableClass="table align-middle table-nowrap table-hover"
                    // buatkan table dengan height yang tidak perlu scroll kebawah, buatkan scroll vertical didalam table
                    divStyle={{ maxHeight: '400px', overflowY: 'auto' }}
                    theadClass="table-light"
                    loading={loading}
                    error={error}                    
                    setPagination={setPagination}
                    customToolbar={
                        <div className="d-flex flex-wrap gap-2 justify-content-end align-items-center">
                             <Button 
                                 color="light" 
                                 onClick={() => setIsFilterModalOpen(true)} 
                                 className="btn btn-sm border bg-white rounded-pill px-3 py-2 d-flex align-items-center gap-1.5 shadow-sm transition-all"
                                 style={{ fontWeight: '600', color: '#475569' }}
                             >
                                 <Filter size={14} className="text-primary" /> Filter
                             </Button>
                             <Button 
                                 color="light" 
                                 onClick={handleImportToExcel} 
                                 className="btn btn-sm border bg-white rounded-pill px-3 py-2 d-flex align-items-center gap-1.5 shadow-sm transition-all"
                                 style={{ fontWeight: '600', color: '#475569' }}
                             >
                                 <FileIcon size={14} className="text-success" /> Import Data
                             </Button>  
                             {isFiltered && (
                                 <Button 
                                     onClick={handleExportToExcel} 
                                     className="btn btn-sm text-white rounded-pill px-3.5 py-2 d-flex align-items-center gap-1.5 shadow-lg border-0 transition-all"
                                     style={{ 
                                         fontWeight: '700', 
                                         background: 'linear-gradient(135deg, #10b981, #059669)',
                                         color: '#fff',
                                         boxShadow: '0 4px 14px rgba(16, 185, 129, 0.35)',
                                         transform: 'scale(1.03)'
                                     }}
                                     onMouseEnter={(e) => e.currentTarget.style.transform = 'scale(1.08)'}
                                     onMouseLeave={(e) => e.currentTarget.style.transform = 'scale(1.03)'}
                                 >
                                     <FileSpreadsheet size={14} className="text-white" /> Download Excel
                                 </Button>
                             )}
                             <Button 
                                 onClick={() => setIsAddModalOpen(true)} 
                                 className="btn btn-sm btn-primary rounded-pill px-3.5 py-2 d-flex align-items-center gap-1.5 shadow transition-all border-0"
                                 style={{ 
                                     fontWeight: '700', 
                                     background: 'linear-gradient(135deg, #1d4ed8, #4f46e5)',
                                     color: '#fff' 
                                 }}
                             >
                                 <Plus size={14} /> Tambah Rambu
                             </Button>
                        </div>
                    }                 
                />

                {/* Filter Modal */}
                <Modal isOpen={isFilterModalOpen} toggle={() => setIsFilterModalOpen(!isFilterModalOpen)} size="lg">
                    <ModalHeader toggle={() => setIsFilterModalOpen(!isFilterModalOpen)}>Filter Data Rambu</ModalHeader>
                    <ModalBody>
                        <Row>
                            <Col md={6} className="mb-3">
                                <Label>Provinsi</Label>
                                <Input type="select" name="prov_id" value={filterValues.prov_id} onChange={handleFilterChange} disabled={!isSuperadmin && !!userProvId}>
                                    <option value="">Pilih Provinsi</option>
                                    {provOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                </Input>
                            </Col>
                            <Col md={6} className="mb-3">
                                <Label>Kota/Kabupaten</Label>
                                <Input type="select" name="city_id" value={filterValues.city_id} onChange={handleFilterChange} disabled={(!isSuperadmin && !!userCityId) || !filterValues.prov_id}>
                                    <option value="">Pilih Kota/Kabupaten</option>
                                    {cityOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                </Input>
                            </Col>
                            <Col md={6} className="mb-3">
                                <Label>Kecamatan</Label>
                                <Input type="select" name="district_id" value={filterValues.district_id} onChange={handleFilterChange} disabled={!filterValues.city_id}>
                                    <option value="">Pilih Kecamatan</option>
                                    {districtOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                </Input>
                            </Col>
                            <Col md={6} className="mb-3">
                                <Label>Kelurahan</Label>
                                <Input type="select" name="subdistrict_id" value={filterValues.subdistrict_id} onChange={handleFilterChange} disabled={!filterValues.district_id}>
                                    <option value="">Pilih Kelurahan</option>
                                    {subdistrictOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                </Input>
                            </Col>
                            <Col md={6} className="mb-3">
                                <Label>Jenis Bencana</Label>
                                <Input type="select" name="disasterTypeId" value={filterValues.disasterTypeId} onChange={handleFilterChange}>
                                    <option value="">Pilih Jenis Bencana</option>
                                    {disasterTypeOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                </Input>
                            </Col>
                             <Col md={6} className="mb-3">
                                <Label>Kategori Rambu</Label>
                                <Input type="select" name="categoryId" value={filterValues.categoryId} onChange={handleFilterChange}>
                                    <option value="">Pilih Kategori</option>
                                    {categoryOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                </Input>
                            </Col>
                             <Col md={6} className="mb-3">
                                 <Label>Status</Label>
                                 <Input type="select" name="status" value={filterValues.status} onChange={handleFilterChange}>
                                     <option value="">Pilih Status</option>
                                     {statusOptions.map(opt => <option key={opt} value={opt}>{opt.toUpperCase()}</option>)}
                                 </Input>
                             </Col>
                             <Col md={6} className="mb-3">
                                 <Label>Jumlah Daun Rambu</Label>
                                 <Input type="select" name="leafCount" value={filterValues.leafCount} onChange={handleFilterChange}>
                                     <option value="">Semua Jumlah Daun</option>
                                     <option value="1">1 Daun</option>
                                     <option value="2">2 Daun</option>
                                     <option value="3">3 Daun</option>
                                     <option value=">3">&gt; 3 Daun</option>
                                 </Input>
                             </Col>
                        </Row>
                    </ModalBody>
                    <ModalFooter>
                        <Button color="secondary" onClick={resetFilters}>Reset</Button>
                        <Button color="primary" onClick={applyFilters}>Terapkan Filter</Button>
                    </ModalFooter>
                </Modal>

                {/* ADD RAMBU MODAL */}
                <Modal isOpen={isAddModalOpen} toggle={() => setIsAddModalOpen(!isAddModalOpen)} size="lg">
                    <ModalHeader toggle={() => setIsAddModalOpen(!isAddModalOpen)}>Tambah Rambu Baru</ModalHeader>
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

                                    {/* STEP 3: Informasi Spasial & Administrasi */}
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
                                         {isAddDuplicate && (
                                             <Col xs={12} className="mb-3">
                                                 <Alert color="danger" className="d-flex align-items-center gap-2 mb-0 py-2 px-3 shadow-sm border-danger border-opacity-25" style={{ backgroundColor: '#fff5f5', color: '#c53030' }}>
                                                     <AlertTriangle size={18} className="text-danger flex-shrink-0" />
                                                     <div style={{ fontSize: '12px' }}>
                                                         <strong className="d-block text-danger">⚠️ Warning: Koordinat GPS Duplikat Terdeteksi!</strong>
                                                         Koordinat GPS ({parseFloat(addForm.lat).toFixed(5)}, {parseFloat(addForm.lng).toFixed(5)}) sudah terdaftar di database untuk rambu lain. Silakan periksa kembali koordinat untuk menghindari penumpukan data.
                                                     </div>
                                                 </Alert>
                                             </Col>
                                         )}
                                    </Row>
                                    
                                    <h6 className="mb-3 text-muted mt-2">Wilayah Administratif</h6>
                                    <Row>
                                        <Col md={6} className="mb-3">
                                            <Label>Provinsi</Label>
                                            <Input type="select" name="prov_id" value={addForm.prov_id} onChange={handleAddChange} disabled={!isSuperadmin && !!userProvId}>
                                                <option value="">Pilih Provinsi</option>
                                                {addProvOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                            </Input>
                                        </Col>
                                        <Col md={6} className="mb-3">
                                            <Label>Kota/Kabupaten</Label>
                                            <Input type="select" name="city_id" value={addForm.city_id} onChange={handleAddChange} disabled={(!isSuperadmin && !!userCityId) || !addForm.prov_id}>
                                                <option value="">Pilih Kota/Kabupaten</option>
                                                {addCityOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                            </Input>
                                        </Col>
                                        <Col md={6} className="mb-3">
                                            <Label>Kecamatan</Label>
                                            <Input type="select" name="district_id" value={addForm.district_id} onChange={handleAddChange} disabled={!addForm.city_id}>
                                                <option value="">Pilih Kecamatan</option>
                                                {addDistrictOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                            </Input>
                                        </Col>
                                        <Col md={6} className="mb-3">
                                            <Label>Kelurahan</Label>
                                            <Input type="select" name="subdistrict_id" value={addForm.subdistrict_id} onChange={handleAddChange} disabled={!addForm.district_id}>
                                                <option value="">Pilih Kelurahan</option>
                                                {addSubdistrictOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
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
                            {isSubmitting ? <><i className="fas fa-spinner fa-spin me-1"></i> Menyimpan...</> : 'Simpan'}
                        </Button>
                    </ModalFooter>
                </Modal>

                {/* EDIT RAMBU MODAL */}
                <Modal isOpen={isEditModalOpen} toggle={() => setIsEditModalOpen(!isEditModalOpen)} size="lg">
                    <ModalHeader toggle={() => setIsEditModalOpen(!isEditModalOpen)}>Edit Rambu</ModalHeader>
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
                                            value={editForm.model_id} 
                                            onChange={handleEditChange}
                                            className="form-control border-primary border-opacity-25"
                                            style={{ fontSize: '13px', fontWeight: '500' }}
                                        >
                                            <option value="">-- Pilih Model Rambu --</option>
                                            {modelOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                        </Input>
                                    </Col>
                                    {(() => {
                                        const sel = modelOptions.find(o => String(o.value) === String(editForm.model_id));
                                        if (sel?.label?.toLowerCase()?.includes("daun > 3")) {
                                            return (
                                                <Col md={12} className="mt-3">
                                                    <Label className="fw-semibold text-secondary mb-1">{"Tentukan Jumlah Daun Rambu (> 3)"} <span className="text-danger">*</span></Label>
                                                    <Input 
                                                        type="select" 
                                                        name="customLeafCount" 
                                                        value={editForm.customLeafCount || 4} 
                                                        onChange={(e) => setEditForm(prev => ({ ...prev, customLeafCount: parseInt(e.target.value) }))}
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
                            {!editForm.model_id ? (
                                <div className="text-center py-5 border rounded-3 bg-light mb-3" style={{ borderStyle: 'dashed', borderWidth: '2px', borderColor: '#ccc' }}>
                                    <h5 className="text-dark fw-bold" style={{ fontSize: '14px' }}>Menunggu Pilihan Model Rambu</h5>
                                    <p className="text-muted small mx-auto mb-0" style={{ maxWidth: '400px', fontSize: '11px' }}>
                                        Silakan pilih Model Rambu di atas terlebih dahulu untuk mengonfigurasi daun rambu.
                                    </p>
                                </div>
                            ) : (
                                <>
                                    {/* STEP 2: Konfigurasi Daun Rambu */}
                                    <h6 className="mb-3 text-muted">Konfigurasi Daun Rambu</h6>
                                    {editLeaves.length === 1 ? (
                                        <Row>
                                            <Col md={6} className="mb-3">
                                                <Label>Kategori Rambu <span className="text-danger">*</span></Label>
                                                <Input 
                                                    type="select" 
                                                    value={editLeaves[0].categoryId} 
                                                    onChange={(e) => updateEditLeaf(0, { categoryId: e.target.value })}
                                                >
                                                    <option value="">Pilih Kategori</option>
                                                    {categoryOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                                </Input>
                                            </Col>
                                            <Col md={6} className="mb-3">
                                                <Label>Jenis Bencana <span className="text-danger">*</span></Label>
                                                <Input 
                                                    type="select" 
                                                    value={editLeaves[0].disasterTypeId} 
                                                    onChange={(e) => updateEditLeaf(0, { disasterTypeId: e.target.value })}
                                                >
                                                    <option value="">Pilih Jenis Bencana</option>
                                                    {disasterTypeOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                                </Input>
                                            </Col>
                                        </Row>
                                    ) : (
                                        <div className="mb-3">
                                            {editLeaves.map((leaf, index) => (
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
                                                                onChange={(e) => updateEditLeaf(index, { categoryId: e.target.value })}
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
                                                                onChange={(e) => updateEditLeaf(index, { disasterTypeId: e.target.value })}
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

                                    {/* STEP 3: Informasi Spasial & Administrasi */}
                                    <h6 className="mb-3 text-muted mt-4">Informasi Spasial & Deskripsi</h6>
                                    <Row>
                                        <Col md={12} className="mb-3">
                                            <Label>Deskripsi / Alamat</Label>
                                            <Input type="textarea" name="description" rows="2" value={editForm.description} onChange={handleEditChange} placeholder="Masukkan alamat atau deskripsi rambu..." />
                                        </Col>
                                        <Col md={6} className="mb-3">
                                            <Label>Latitude <span className="text-danger">*</span></Label>
                                            <Input type="number" name="lat" value={editForm.lat} onChange={handleEditChange} placeholder="-6.2000" />
                                        </Col>
                                        <Col md={6} className="mb-3">
                                            <Label>Longitude <span className="text-danger">*</span></Label>
                                            <Input type="number" name="lng" value={editForm.lng} onChange={handleEditChange} placeholder="106.8166" />
                                            {isEditDuplicate && (
                                                <div className="mt-2">
                                                    <Alert color="danger" className="d-flex align-items-center gap-2 mb-0 py-2 px-3 shadow-sm border-danger border-opacity-25" style={{ backgroundColor: '#fff5f5', color: '#c53030' }}>
                                                        <AlertTriangle size={18} className="text-danger flex-shrink-0" />
                                                        <div style={{ fontSize: '11px', lineHeight: '1.25' }}>
                                                            <strong className="d-block text-danger">⚠️ Warning: Koordinat GPS Duplikat Terdeteksi!</strong>
                                                            Koordinat GPS ({parseFloat(editForm.lat).toFixed(5)}, {parseFloat(editForm.lng).toFixed(5)}) sudah terdaftar di database untuk rambu lain. Silakan periksa kembali koordinat untuk menghindari penumpukan data.
                                                        </div>
                                                    </Alert>
                                                </div>
                                            )}
                                        </Col>
                                    </Row>
                                    
                                    <h6 className="mb-3 text-muted mt-2">Wilayah Administratif</h6>
                                    <Row>
                                        <Col md={6} className="mb-3">
                                            <Label>Provinsi</Label>
                                            <Input type="select" name="prov_id" value={editForm.prov_id} onChange={handleEditChange} disabled={!isSuperadmin && !!userProvId}>
                                                <option value="">Pilih Provinsi</option>
                                                {editProvOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                            </Input>
                                        </Col>
                                        <Col md={6} className="mb-3">
                                            <Label>Kota/Kabupaten</Label>
                                            <Input type="select" name="city_id" value={editForm.city_id} onChange={handleEditChange} disabled={(!isSuperadmin && !!userCityId) || !editForm.prov_id}>
                                                 <option value="">Pilih Kota/Kabupaten</option>
                                                 {editCityOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                            </Input>
                                        </Col>
                                        <Col md={6} className="mb-3">
                                            <Label>Kecamatan</Label>
                                            <Input type="select" name="district_id" value={editForm.district_id} onChange={handleEditChange} disabled={!editForm.city_id}>
                                                <option value="">Pilih Kecamatan</option>
                                                {editDistrictOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                            </Input>
                                        </Col>
                                        <Col md={6} className="mb-3">
                                            <Label>Kelurahan</Label>
                                            <Input type="select" name="subdistrict_id" value={editForm.subdistrict_id} onChange={handleEditChange} disabled={!editForm.district_id}>
                                                <option value="">Pilih Kelurahan</option>
                                                {editSubdistrictOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                            </Input>
                                        </Col>
                                        <Col md={12}>
                                            <small className="text-info">
                                                <i className="fas fa-info-circle me-1"></i> 
                                                Perubahan wilayah dapat berbeda dengan koordinat GPS yang terdeteksi. Pastikan data sesuai.
                                            </small>
                                        </Col>
                                    </Row>

                                    <h6 className="mb-3 text-muted mt-2">Detail Aset Lainnya</h6>
                                    <Row>
                                        <Col md={6} className="mb-3">
                                            <Label>Sumber Dana</Label>
                                            <Input type="select" name="cost_id" value={editForm.cost_id} onChange={handleEditChange}>
                                                <option value="">Pilih Sumber Dana</option>
                                                {costSourceOptions.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                            </Input>
                                        </Col>
                                        <Col md={6} className="mb-3">
                                            <Label>Tahun Anggaran</Label>
                                            <Input type="select" name="year" value={editForm.year} onChange={handleEditChange}>
                                                {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
                                            </Input>
                                        </Col>
                                    </Row>
                                </>
                            )}

                            <h6 className="mb-3 text-muted mt-2">Foto Dokumentasi</h6>
                            <div className="mb-3">
                                <Input type="file" accept="image/png, image/jpeg" multiple onChange={handleEditFileChange} 
                                    disabled={existingPhotos.length - deletePhotoIds.length + editFiles.length >= 4} />
                            </div>
                            <div className="d-flex gap-2 flex-wrap">
                                {/* Existing Photos */}
                                {existingPhotos.map((photo) => {
                                    if(deletePhotoIds.includes(photo.id)) return null;
                                    return (
                                        <div key={photo.id} className="position-relative border rounded p-1" style={{ width: '100px', height: '100px' }}>
                                            <img src={photo.url.includes('/public') ? photo.url : `${import.meta.env.VITE_APP_IMAGE_URL}${photo.url.startsWith('/') ? photo.url.substring(1) : photo.url}`} alt="existing" className="w-100 h-100 object-fit-cover rounded" />
                                            <button 
                                                type="button" 
                                                className="btn btn-danger btn-sm p-0 position-absolute top-0 end-0 rounded-circle d-flex align-items-center justify-content-center"
                                                style={{ width: '20px', height: '20px', transform: 'translate(30%, -30%)' }}
                                                onClick={() => removeExistingPhoto(photo.id)}
                                            >
                                                &times;
                                            </button>
                                        </div>
                                    );
                                })}
                                {/* New Files */}
                                {editFiles.map((f, i) => (
                                    <div key={i} className="position-relative border rounded p-1" style={{ width: '100px', height: '100px' }}>
                                        <img src={f.preview} alt="preview" className="w-100 h-100 object-fit-cover rounded" />
                                        <button 
                                            type="button" 
                                            className="btn btn-danger btn-sm p-0 position-absolute top-0 end-0 rounded-circle d-flex align-items-center justify-content-center"
                                            style={{ width: '20px', height: '20px', transform: 'translate(30%, -30%)' }}
                                            onClick={() => removeEditFile(i)}
                                        >
                                            &times;
                                        </button>
                                    </div>
                                ))}
                            </div>

                        </form>
                    </ModalBody>
                    <ModalFooter>
                         <Button color="secondary" onClick={() => setIsEditModalOpen(false)} disabled={isSubmitting}>Batal</Button>
                         <Button color="primary" onClick={handleEditSubmit} disabled={isSubmitting}>
                             {isSubmitting ? <><i className="fas fa-spinner fa-spin me-1"></i> Menyimpan...</> : 'Simpan Perubahan'}
                         </Button>
                    </ModalFooter>
                </Modal>

                {/* Detail Modal */}
                <Modal isOpen={isDetailModalOpen} toggle={() => setIsDetailModalOpen(!isDetailModalOpen)} size="xl" centered>
                    <ModalHeader toggle={() => setIsDetailModalOpen(!isDetailModalOpen)}>Detail Rambu</ModalHeader>
                    <ModalBody>
                        {detailData ? (
                            <div className="container-fluid">
                                <Row className="mb-4">
                                    <Col md={6}>
                                        <h6 className="mb-2 text-muted">Lokasi Peta</h6>
                                        <div 
                                            ref={detailMapContainerRef} 
                                            className="w-100 rounded border" 
                                            style={{ height: '300px' }}
                                        />
                                    </Col>
                                    <Col md={6}>
                                        <h6 className="mb-2 text-muted">Foto Rambu</h6>
                                        {detailData.photos && detailData.photos.length > 0 ? (
                                            <div className="w-100 bg-light rounded border p-2 d-flex flex-wrap gap-2 align-content-start overflow-auto" style={{ height: '300px' }}>
                                                {detailData.photos.map((photo, idx) => {
                                                    const url = photo.url;
                                                    const src = url.includes('/public') 
                                                        ? url 
                                                        : `${import.meta.env.VITE_APP_IMAGE_URL}${url.startsWith('/') ? url.substring(1) : url}`;
                                                    
                                                    return (
                                                        <a key={idx} href={src} target="_blank" rel="noreferrer" className="d-block border rounded overflow-hidden" style={{ width: '100px', height: '100px' }}>
                                                            <img 
                                                                src={src}
                                                                alt={`Rambu ${idx + 1}`} 
                                                                className="w-100 h-100 object-fit-cover"
                                                            />
                                                        </a>
                                                    );
                                                })}
                                            </div>
                                        ) : (
                                            <div className="w-100 d-flex align-items-center justify-content-center bg-light text-muted border rounded" style={{ height: '300px' }}>
                                                No Image
                                            </div>
                                        )}
                                    </Col>
                                </Row>

                                <h5 className="mb-3 border-bottom pb-2">Informasi Rambu</h5>
                                <Row>
                                    <Col md={6}>
                                        <table className="table table-borderless table-sm">
                                            <tbody>
                                                <tr><td className="text-muted w-25">Kategori</td><td>: {detailData.categoryName || '-'}</td></tr>
                                                <tr><td className="text-muted">Jenis Bencana</td><td>: {detailData.disasterTypeName || '-'}</td></tr>
                                                <tr><td className="text-muted">Model</td><td>: {detailData.model || '-'}</td></tr>
                                                <tr><td className="text-muted">Sumber Dana</td><td>: {detailData.costsource || '-'}</td></tr>
                                                <tr><td className="text-muted">Tahun</td><td>: {detailData.year || '-'}</td></tr>
                                            </tbody>
                                        </table>
                                    </Col>
                                    <Col md={6}>
                                        <table className="table table-borderless table-sm">
                                            <tbody>
                                                <tr><td className="text-muted w-25">Provinsi</td><td>: {detailData.provinceName || '-'}</td></tr>
                                                <tr><td className="text-muted">Kota/Kab</td><td>: {detailData.cityName || '-'}</td></tr>
                                                <tr><td className="text-muted">Kecamatan</td><td>: {detailData.districtName || '-'}</td></tr>
                                                <tr><td className="text-muted">Kelurahan</td><td>: {detailData.subdistrictName || '-'}</td></tr>
                                                <tr><td className="text-muted">Koordinat</td><td>: {detailData.lat}, {detailData.lng}</td></tr>
                                            </tbody>
                                        </table>
                                    </Col>
                                    <Col md={12} className="mt-2">
                                        <div className="p-2 bg-light rounded">
                                            <span className="text-muted me-2">Deskripsi:</span>
                                            {(() => {
                                                const p = parseDescription(detailData.description);
                                                return p.text || '-';
                                            })()}
                                        </div>
                                    </Col>
                                </Row>
 
                                {(() => {
                                    const latStr = formatCoord(detailData.lat);
                                    const lngStr = formatCoord(detailData.lng);
                                    
                                    // Group coordinates matched
                                    const matched = existingRambus.filter(er => 
                                        formatCoord(er.lat) === latStr && 
                                        formatCoord(er.lng) === lngStr
                                    );

                                    // Expand virtual leaves
                                    const siblingLeaves = [];
                                    matched.forEach(item => {
                                        // Primary Leaf
                                        siblingLeaves.push({
                                            id: item.id,
                                            isPrimary: true,
                                            categoryName: item.categoryName,
                                            disasterTypeName: item.disasterTypeName,
                                            status: item.status,
                                            year: item.year || item.RambuProps?.[0]?.year
                                        });

                                        // Extra Leaves from Description
                                        const parsed = parseDescription(item.description);
                                        if (parsed.extraLeaves && parsed.extraLeaves.length > 0) {
                                            parsed.extraLeaves.forEach((extraLeaf, idx) => {
                                                const catOpt = categoryOptions.find(opt => Number(opt.value) === Number(extraLeaf.categoryId));
                                                const disOpt = disasterTypeOptions.find(opt => Number(opt.value) === Number(extraLeaf.disasterTypeId));
                                                
                                                siblingLeaves.push({
                                                    id: `${item.id}-extra-${idx}`,
                                                    isPrimary: false,
                                                    categoryName: catOpt ? catOpt.label : `Kategori #${extraLeaf.categoryId}`,
                                                    disasterTypeName: disOpt ? disOpt.label : `Bencana #${extraLeaf.disasterTypeId}`,
                                                    status: item.status,
                                                    year: item.year || item.RambuProps?.[0]?.year
                                                });
                                            });
                                         }
                                    });

                                    if (siblingLeaves.length > 1) {
                                        return (
                                            <div className="mt-4">
                                                <h5 className="mb-3 border-bottom pb-2 text-primary d-flex align-items-center gap-2" style={{ fontSize: '14px' }}>
                                                    <i className="fas fa-layer-group"></i>
                                                    <span>Daftar Daun Rambu Terkait ({siblingLeaves.length} Daun)</span>
                                                </h5>
                                                <Row>
                                                    {siblingLeaves.map((leaf, index) => (
                                                        <Col md={6} key={leaf.id} className="mb-3">
                                                            <div 
                                                                className="card shadow-none border rounded-3 p-3 mb-0 bg-white" 
                                                                style={{ 
                                                                    borderLeft: leaf.isPrimary ? '4px solid #1a73e8' : '4px solid #e0e0e0',
                                                                    backgroundColor: leaf.isPrimary ? '#fcfdfe' : '#ffffff'
                                                                }}
                                                            >
                                                                <div className="d-flex justify-content-between align-items-center mb-2">
                                                                    <h6 className="fw-bold mb-0 text-dark" style={{ fontSize: '12px' }}>
                                                                        <span className="badge bg-primary text-white rounded-pill px-2 py-0.5 me-2" style={{ fontSize: '9px' }}>Daun {index + 1}</span>
                                                                        {leaf.categoryName || 'Kategori tidak diketahui'}
                                                                    </h6>
                                                                    <span className={`badge ${getStatusColor(leaf.status)} border rounded px-1.5 py-0.5`} style={{ fontSize: '9px' }}>
                                                                        {leaf.status?.toUpperCase()}
                                                                    </span>
                                                                </div>
                                                                <div className="text-secondary small mt-1" style={{ fontSize: '11px' }}>
                                                                    <div className="mb-1">
                                                                        <strong>Jenis Bencana:</strong> {leaf.disasterTypeName || '-'}
                                                                    </div>
                                                                    <div>
                                                                        <strong>Tahun Anggaran:</strong> {leaf.year || (leaf.RambuProps?.[0]?.year) || '-'}
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        </Col>
                                                    ))}
                                                </Row>
                                            </div>
                                        );
                                    }
                                    return null;
                                })()}
                            </div>
                        ) : (
                            <div className="text-center p-5"><span className="spinner-border text-primary"></span> Memuat...</div>
                        )}
                    </ModalBody>
                    <ModalFooter>
                         <Button color="secondary" onClick={() => setIsDetailModalOpen(false)}>Tutup</Button>
                         <Button color="warning" className="text-white" onClick={() => {
                             setIsDetailModalOpen(false);
                             handleEditClick(detailData.id);
                         }}>
                             <i className="fas fa-edit me-1"></i> Edit
                         </Button>
                    </ModalFooter>
                </Modal>

                {/* Leaves Detail Modal */}
                <Modal isOpen={isLeavesModalOpen} toggle={() => setIsLeavesModalOpen(!isLeavesModalOpen)} size="md" centered>
                    <ModalHeader toggle={() => setIsLeavesModalOpen(!isLeavesModalOpen)} className="bg-primary text-white">
                        <i className="fas fa-layer-group me-2"></i> Detail Daun Rambu
                    </ModalHeader>
                    <ModalBody className="p-4" style={{ backgroundColor: '#fafbfc' }}>
                        {activeLeaves && activeLeaves.length > 0 ? (
                            <>
                                <div className="mb-4 text-muted p-3 bg-white rounded border shadow-sm" style={{ fontSize: '12px' }}>
                                    <div className="mb-1.5">
                                        <i className="mdi mdi-map-marker text-danger me-1"></i>
                                        <strong>Koordinat Bersama:</strong> {activeLeaves[0]?.lat?.toFixed(5)}, {activeLeaves[0]?.lng?.toFixed(5)}
                                    </div>
                                    <div>
                                        <i className="mdi mdi-home-map-marker text-muted me-1"></i>
                                        <strong>Wilayah:</strong> {activeLeaves[0]?.cityName || '-'}, {activeLeaves[0]?.provinceName || '-'}
                                    </div>
                                </div>
                                
                                <div className="leaves-container">
                                    {activeLeaves.map((leaf, index) => (
                                        <Card key={leaf.id} className="border shadow-none mb-3 p-3 bg-white" style={{ borderLeft: '4px solid #1a73e8' }}>
                                            <div className="d-flex justify-content-between align-items-center mb-2">
                                                <h6 className="text-dark fw-bold mb-0" style={{ fontSize: '13px' }}>
                                                    <span className="badge bg-primary text-white rounded-pill px-2 py-0.5 me-2" style={{ fontSize: '9px' }}>Daun {index + 1}</span>
                                                    {leaf.categoryName || 'Kategori tidak diketahui'}
                                                </h6>
                                                <span className={`badge ${getStatusColor(leaf.status)} border rounded px-1.5 py-0.5`} style={{ fontSize: '9.5px' }}>
                                                    {leaf.status?.toUpperCase()}
                                                </span>
                                            </div>
                                            <div className="text-secondary small mt-1" style={{ fontSize: '11px' }}>
                                                <div className="mb-1">
                                                    <strong>Jenis Bencana:</strong> {leaf.disasterTypeName || '-'}
                                                </div>
                                                <div>
                                                    <strong>Tahun Anggaran:</strong> {leaf.year || (leaf.RambuProps?.[0]?.year) || '-'}
                                                </div>
                                            </div>
                                        </Card>
                                    ))}
                                </div>
                            </>
                        ) : (
                            <div className="text-center p-4">Tidak ada data daun rambu ditemukan.</div>
                        )}
                    </ModalBody>
                    <ModalFooter className="bg-light">
                        <Button color="secondary" onClick={() => setIsLeavesModalOpen(false)}>Tutup</Button>
                    </ModalFooter>
                </Modal>

                {/* Delete Confirmation Modal */}
                <Modal isOpen={isDeleteModalOpen} toggle={() => setIsDeleteModalOpen(!isDeleteModalOpen)} centered>
                    <ModalHeader toggle={() => setIsDeleteModalOpen(!isDeleteModalOpen)} className="text-danger">
                        Apakah anda yakin ingin menghapus rambu ini?
                    </ModalHeader>
                    <ModalBody>
                        <div className="d-flex justify-content-center gap-3 my-3">
                            <Button color="danger" size="md" onClick={() => handleConfirmDelete('permanent')}>
                                <i className="fas fa-trash me-1"></i> Hapus 
                            </Button>
                            <Button color="warning" size="md" className="text-white" onClick={() => handleConfirmDelete('trash')}>
                                <i className="fas fa-trash-restore me-1"></i> Archived
                            </Button>
                        </div>
                    </ModalBody>
                    <ModalFooter className="flex-column align-items-start bg-light text-muted small">
                        <div><i className="fas fa-info-circle me-1"></i> Data yang terhapus selamanya <b>tidak bisa</b> dimunculkan lagi di kemudian hari.</div>
                        <div><i className="fas fa-archive me-1"></i> Data yang dimasukan ke dalam archived dapat dilihat di menu Archive.</div>
                    </ModalFooter>
                </Modal>
                {/* Import Excel Modal */}
                <Modal 
                    isOpen={isImportExcelModalOpen} 
                    toggle={handleToggleImportModal} 
                    size="xl" 
                    style={{ 
                        maxWidth: parsedRows.length > 0 ? '98%' : '520px', 
                        width: '100%', 
                        transition: 'all 0.3s ease-in-out' 
                    }} 
                    centered
                >
                    <ModalHeader toggle={handleToggleImportModal} className="text-success border-bottom bg-light">
                        <div className="d-flex align-items-center gap-2">
                            <FileSpreadsheet className="text-success" size={24} />
                            <span className="fw-bold">
                                {parsedRows.length > 0 
                                    ? `Review & Lengkapi Data Import Bulk (${parsedRows.length} Baris)` 
                                    : "Import Bulk Rambu via Excel"
                                }
                            </span>
                        </div>
                    </ModalHeader>
                    <ModalBody className="p-4" style={{ backgroundColor: '#fcfcfc' }}>
                        {parsedRows.length === 0 ? (
                            /* --- UPLOAD FILE SECTION --- */
                            <div className="d-flex flex-column gap-4 py-3">
                                <div className="text-center p-5 rounded-3 border-2 border-dashed border-success bg-soft-success bg-opacity-10 d-flex flex-column align-items-center justify-content-center gap-3">
                                    <div className="p-3 bg-success rounded-circle bg-opacity-10 text-success">
                                        <Upload size={32} />
                                    </div>
                                    <div>
                                        <h5 className="fw-bold text-success mb-1">Unggah Dokumen Excel (.xlsx)</h5>
                                        <p className="text-muted small mb-0">Format kolom wajib: Kecamatan, Kelurahan/Desa, Lat, Long, Jenis Rambu</p>
                                    </div>
                                    <div style={{ maxWidth: '350px', width: '100%' }}>
                                        <Input 
                                            type="file" 
                                            accept=".xlsx, .xls"
                                            onChange={(e) => {
                                                setImportFile(e.target.files[0]);
                                                setImportResult(null);
                                            }}
                                            disabled={importLoading}
                                            className="form-control border-success"
                                        />
                                    </div>
                                    <span className="text-muted small">Maksimal 100 baris per sekali import untuk menjamin keakuratan koordinat GPS.</span>
                                </div>

                                {/* Sample File Link */}
                                <div className="p-3 bg-light rounded-3 d-flex align-items-center justify-content-between">
                                    <div className="d-flex align-items-center gap-2">
                                        <FileIcon className="text-muted" size={20} />
                                        <div>
                                            <div className="fw-bold small text-dark">Gunakan Template Standar BNPB</div>
                                            <div className="text-muted small" style={{ fontSize: '11px' }}>Gunakan format agar ID database sinkron otomatis.</div>
                                        </div>
                                    </div>
                                    <a 
                                        href="/uploads/sample_data_excel.xlsx" 
                                        className="btn btn-outline-success btn-sm fw-bold d-flex align-items-center gap-1"
                                        download
                                    >
                                        Download Template
                                    </a>
                                </div>

                                {/* Loading Overlay */}
                                {importLoading && (
                                    <div className="text-center py-4 bg-white rounded-3 shadow-sm border border-light d-flex align-items-center justify-content-center gap-2">
                                        <Spinner size="md" color="success" />
                                        <span className="fw-semibold text-success">Menganalisis file & mengecek koordinat wilayah di database...</span>
                                    </div>
                                )}

                                {/* Error Alert */}
                                {!importLoading && importResult && importResult.type === 'error' && (
                                    <Alert color="danger" className="d-flex align-items-center gap-2 mb-0">
                                        <XCircle size={20} className="flex-shrink-0" />
                                        <div>
                                            <div className="fw-bold">{importResult.message}</div>
                                            {importResult.details && (
                                                <ul className="mb-0 mt-1 small ps-3">
                                                    {importResult.details.map((d, i) => <li key={i}>{d}</li>)}
                                                </ul>
                                            )}
                                        </div>
                                    </Alert>
                                )}

                                <div className="d-flex justify-content-end gap-2 border-top pt-3">
                                    <Button color="light" onClick={handleToggleImportModal} disabled={importLoading}>Batal</Button>
                                    <Button 
                                        color="success" 
                                        onClick={handleUploadExcel} 
                                        disabled={importLoading || !importFile}
                                        className="fw-bold px-4"
                                    >
                                        {importLoading ? "Sedang Memproses..." : "Mulai Parsing Data"}
                                    </Button>
                                </div>
                            </div>
                        ) : (
                            /* --- INTERACTIVE REVIEW GRID SECTION --- */
                            <div className="d-flex flex-column gap-3">
                                
                                {/* Info Banner */}
                                <div className="p-3 bg-light border rounded-3 d-flex align-items-center justify-content-between">
                                    <div className="d-flex align-items-center gap-2">
                                        <CheckCircle className="text-success animate-pulse" size={22} />
                                        <div>
                                            <span className="fw-bold text-dark">Data Excel Berhasil Diparse!</span>
                                            <span className="text-muted small d-block" style={{ fontSize: '12px' }}>
                                                Silakan review data sebelum menyimpan. Baris berwarna <strong>merah muda (DB GANDA)</strong> telah terdaftar di database, dan <strong>kuning (EXCEL GANDA)</strong> ganda dalam berkas ini.
                                            </span>
                                        </div>
                                    </div>
                                    <span className="badge bg-success bg-opacity-10 text-success fw-bold px-3 py-2 fs-6">
                                        {parsedRows.length} Rambu Terdeteksi
                                    </span>
                                </div>

                                {/* Validation Summary Messages */}
                                {!importLoading && importResult && importResult.type === 'error' && (
                                    <Alert color="danger" className="p-3 mb-0 rounded-3">
                                        <div className="d-flex align-items-center gap-2 mb-2 fw-bold text-danger">
                                            <AlertTriangle size={20} />
                                            <span>Validasi Gagal: Silakan perbaiki kolom yang kosong!</span>
                                        </div>
                                        <div style={{ maxHeight: '120px', overflowY: 'auto' }} className="small ps-4">
                                            <ul className="mb-0 text-danger">
                                                {importResult.details ? importResult.details.map((d, i) => <li key={i}>{d}</li>) : <li>{importResult.message}</li>}
                                            </ul>
                                        </div>
                                    </Alert>
                                )}

                                {/* --- BULK ACTION TOOLBAR --- */}
                                <div className="p-3 rounded-3 border bg-soft-light" style={{ borderLeft: '4px solid #198754', backgroundColor: '#f8f9fa' }}>
                                    <div className="fw-bold text-success mb-2 text-uppercase d-flex align-items-center gap-1" style={{ fontSize: '12px', letterSpacing: '0.5px' }}>
                                        <span>⚡ Alat Pengisi Masal (Bulk Action Helper)</span>
                                    </div>
                                    <Row className="g-2 align-items-center">
                                        <Col md={3}>
                                            <Input 
                                                type="select" 
                                                value={bulkActionCol}
                                                onChange={(e) => {
                                                    setBulkActionCol(e.target.value);
                                                    setBulkActionVal('');
                                                }}
                                                className="form-select-sm"
                                            >
                                                <option value="">-- Pilih Kolom Pengisian --</option>
                                                <option value="disasterTypeId">Jenis Bencana (Wajib)</option>
                                                <option value="categoryId">Jenis Rambu (Wajib)</option>
                                                <option value="model_id">Model Rambu</option>
                                                <option value="cost_id">Sumber Dana</option>
                                                <option value="year">Tahun Anggaran</option>
                                                <option value="isSimulation">Apakah Simulasi?</option>
                                            </Input>
                                        </Col>
                                        <Col md={4}>
                                            {bulkActionCol === 'categoryId' && (
                                                <Input 
                                                    type="select" 
                                                    value={bulkActionVal}
                                                    onChange={(e) => setBulkActionVal(e.target.value)}
                                                    className="form-select-sm"
                                                >
                                                    <option value="">-- Pilih Jenis Rambu --</option>
                                                    {categoryOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                                </Input>
                                            )}
                                            {bulkActionCol === 'disasterTypeId' && (
                                                <Input 
                                                    type="select" 
                                                    value={bulkActionVal}
                                                    onChange={(e) => setBulkActionVal(e.target.value)}
                                                    className="form-select-sm"
                                                >
                                                    <option value="">-- Pilih Jenis Bencana --</option>
                                                    {disasterTypeOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                                </Input>
                                            )}
                                            {bulkActionCol === 'model_id' && (
                                                <Input 
                                                    type="select" 
                                                    value={bulkActionVal}
                                                    onChange={(e) => setBulkActionVal(e.target.value)}
                                                    className="form-select-sm"
                                                >
                                                    <option value="">-- Pilih Model --</option>
                                                    {modelOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                                </Input>
                                            )}
                                            {bulkActionCol === 'cost_id' && (
                                                <Input 
                                                    type="select" 
                                                    value={bulkActionVal}
                                                    onChange={(e) => setBulkActionVal(e.target.value)}
                                                    className="form-select-sm"
                                                >
                                                    <option value="">-- Pilih Sumber Dana --</option>
                                                    {costSourceOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                                </Input>
                                            )}
                                            {bulkActionCol === 'year' && (
                                                <Input 
                                                    type="select" 
                                                    value={bulkActionVal}
                                                    onChange={(e) => setBulkActionVal(e.target.value)}
                                                    className="form-select-sm"
                                                >
                                                    <option value="">-- Pilih Tahun --</option>
                                                    {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
                                                </Input>
                                            )}
                                            {bulkActionCol === 'isSimulation' && (
                                                <Input 
                                                    type="select" 
                                                    value={bulkActionVal}
                                                    onChange={(e) => setBulkActionVal(e.target.value)}
                                                    className="form-select-sm"
                                                >
                                                    <option value="">-- Apakah Simulasi --</option>
                                                    <option value="1">Ya (Simulasi)</option>
                                                    <option value="0">Tidak (Rambu Fisik Nyata)</option>
                                                </Input>
                                            )}
                                            {!bulkActionCol && (
                                                <Input type="text" placeholder="Pilih kolom pengisian terlebih dahulu" disabled className="form-control-sm" />
                                            )}
                                        </Col>
                                        <Col md={3}>
                                            <Button 
                                                color="success" 
                                                size="sm" 
                                                onClick={handleApplyBulkAction}
                                                disabled={!bulkActionCol || bulkActionVal === ''}
                                                className="fw-bold d-flex align-items-center gap-1"
                                            >
                                                <span>Terapkan ke Semua Baris</span>
                                            </Button>
                                        </Col>
                                    </Row>
                                </div>

                                {/* --- EXCEL ROWS PREVIEW SCROLLABLE TABLE --- */}
                                <div className="table-responsive border rounded-3 bg-white shadow-sm" style={{ maxHeight: '55vh', overflowY: 'auto' }}>
                                    <table className="table table-bordered table-hover align-middle mb-0 text-dark" style={{ minWidth: '2600px', fontSize: '12px' }}>
                                        <thead className="table-light sticky-top fw-bold text-center" style={{ zIndex: 10, top: 0, borderBottom: '2px solid #dee2e6' }}>
                                            <tr>
                                                <th style={{ width: '45px' }}>No</th>
                                                <th style={{ width: '130px' }}>Kecamatan (Excel)</th>
                                                <th style={{ width: '130px' }}>Kelurahan/Desa (Excel)</th>
                                                <th style={{ width: '130px' }}>Latitude</th>
                                                <th style={{ width: '130px' }}>Longitude</th>
                                                <th style={{ width: '60px' }}>Cek GPS</th>
                                                <th style={{ width: '180px' }}>Provinsi</th>
                                                <th style={{ width: '180px' }}>Kabupaten/Kota</th>
                                                <th style={{ width: '180px' }}>Kecamatan (DB)</th>
                                                <th style={{ width: '180px' }}>Kelurahan/Desa (DB)</th>
                                                <th style={{ width: '220px' }}>Jenis Rambu (Wajib)</th>
                                                <th style={{ width: '180px' }}>Jenis Bencana (Wajib)</th>
                                                <th style={{ width: '140px' }}>Model</th>
                                                <th style={{ width: '130px' }}>Sumber Dana</th>
                                                <th style={{ width: '90px' }}>Tahun</th>
                                                <th style={{ width: '110px' }}>Simulasi?</th>
                                                <th style={{ width: '200px' }}>Deskripsi Rambu</th>
                                                <th style={{ width: '140px' }}>Foto GPS (Opsional)</th>
                                                <th style={{ width: '50px' }}>Hapus</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {parsedRows.map((row, idx) => {
                                                const hasLocError = !row.prov_id || !row.city_id || !row.district_id || !row.subdistrict_id;
                                                const hasPhotoError = false;

                                                const latStr = formatCoord(row.lat);
                                                const lngStr = formatCoord(row.lng);

                                                const isDbDup = latStr && lngStr && existingRambus.some(er => 
                                                    formatCoord(er.lat) === latStr && 
                                                    formatCoord(er.lng) === lngStr
                                                );

                                                const isExDup = latStr && lngStr && parsedRows.some((otherRow, otherIdx) => 
                                                    otherIdx !== idx &&
                                                    formatCoord(otherRow.lat) === latStr && 
                                                    formatCoord(otherRow.lng) === lngStr
                                                );

                                                const isDup = isDbDup || isExDup;
                                                let rowBg = 'transparent';
                                                if (hasLocError) rowBg = '#fff8f8';
                                                if (isExDup) rowBg = '#fff9e6'; // warm light orange for excel duplicates
                                                if (isDbDup) rowBg = '#ffebe6'; // warm light red for database duplicates

                                                return (
                                                    <tr key={row.key} style={{ backgroundColor: rowBg, transition: 'background-color 0.2s ease' }}>
                                                        <td className="text-center fw-bold bg-light" style={{ position: 'relative', minWidth: '85px' }}>
                                                            <div>{idx + 1}</div>
                                                            {isDbDup && (
                                                                <div className="mt-1" style={{ fontSize: '9px' }}>
                                                                    <span className="badge bg-danger text-white rounded-pill px-2 py-1" title="Koordinat GPS ini sudah terdaftar di database (Mencegah Penumpukan Data)">
                                                                        DB GANDA
                                                                    </span>
                                                                </div>
                                                            )}
                                                            {isExDup && (
                                                                <div className="mt-1" style={{ fontSize: '9px' }}>
                                                                    <span className="badge bg-warning text-dark rounded-pill px-2 py-1" title="Koordinat GPS ini ganda dengan baris lain di Excel ini">
                                                                        EXCEL GANDA
                                                                    </span>
                                                                </div>
                                                            )}
                                                        </td>
                                                        <td className="text-muted bg-light bg-opacity-50">{row.excelKecamatan}</td>
                                                        <td className="text-muted bg-light bg-opacity-50">{row.excelDesa}</td>
                                                        
                                                        {/* Lat Input */}
                                                        <td>
                                                            <Input 
                                                                type="text" 
                                                                value={row.lat} 
                                                                onChange={(e) => updateRow(idx, { lat: e.target.value })}
                                                                className="form-control-sm text-center"
                                                                style={{ fontSize: '11px', height: '28px' }}
                                                            />
                                                        </td>
                                                        
                                                        {/* Lng Input */}
                                                        <td>
                                                            <Input 
                                                                type="text" 
                                                                value={row.lng} 
                                                                onChange={(e) => updateRow(idx, { lng: e.target.value })}
                                                                className="form-control-sm text-center"
                                                                style={{ fontSize: '11px', height: '28px' }}
                                                            />
                                                        </td>

                                                        {/* Geocoder Check Button */}
                                                        <td className="text-center">
                                                            <Button 
                                                                color="primary" 
                                                                size="sm" 
                                                                onClick={() => handleResolveGPS(idx)}
                                                                title="Cari & sinkronisasi nama wilayah secara otomatis berdasarkan koordinat Lat/Long"
                                                                style={{ padding: '2px 6px', height: '26px' }}
                                                            >
                                                                <RefreshCw size={13} />
                                                            </Button>
                                                        </td>

                                                        {/* Province Select */}
                                                        <td>
                                                            <Input 
                                                                type="select" 
                                                                value={row.prov_id || ''}
                                                                onChange={async (e) => {
                                                                    const val = e.target.value;
                                                                    updateRow(idx, { prov_id: val, city_id: '', district_id: '', subdistrict_id: '' });
                                                                    if (val) await loadCitiesForProv(val);
                                                                }}
                                                                className={`form-select-sm ${!row.prov_id ? 'border-danger bg-soft-danger bg-opacity-10' : ''}`}
                                                                style={{ fontSize: '11px', height: '28px' }}
                                                            >
                                                                <option value="">-- Pilih Provinsi --</option>
                                                                {provOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                                            </Input>
                                                        </td>

                                                        {/* City Select */}
                                                        <td>
                                                            <Input 
                                                                type="select" 
                                                                value={row.city_id || ''}
                                                                onChange={async (e) => {
                                                                    const val = e.target.value;
                                                                    updateRow(idx, { city_id: val, district_id: '', subdistrict_id: '' });
                                                                    if (val) await loadDistrictsForCity(val);
                                                                }}
                                                                className={`form-select-sm ${!row.city_id ? 'border-danger bg-soft-danger bg-opacity-10' : ''}`}
                                                                disabled={!row.prov_id}
                                                                style={{ fontSize: '11px', height: '28px' }}
                                                            >
                                                                <option value="">-- Pilih Kota --</option>
                                                                {(cityCache[row.prov_id] || []).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                                            </Input>
                                                        </td>

                                                        {/* District Select */}
                                                        <td>
                                                            <Input 
                                                                type="select" 
                                                                value={row.district_id || ''}
                                                                onChange={async (e) => {
                                                                    const val = e.target.value;
                                                                    updateRow(idx, { district_id: val, subdistrict_id: '' });
                                                                    if (val) await loadSubdistrictsForDistrict(val);
                                                                }}
                                                                className={`form-select-sm ${!row.district_id ? 'border-danger bg-soft-danger bg-opacity-10' : ''}`}
                                                                disabled={!row.city_id}
                                                                style={{ fontSize: '11px', height: '28px' }}
                                                            >
                                                                <option value="">-- Pilih Kecamatan --</option>
                                                                {(districtCache[row.city_id] || []).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                                            </Input>
                                                        </td>

                                                        {/* Subdistrict Select */}
                                                        <td>
                                                            <Input 
                                                                type="select" 
                                                                value={row.subdistrict_id || ''}
                                                                onChange={(e) => updateRow(idx, { subdistrict_id: e.target.value })}
                                                                className={`form-select-sm ${!row.subdistrict_id ? 'border-danger bg-soft-danger bg-opacity-10' : ''}`}
                                                                disabled={!row.district_id}
                                                                style={{ fontSize: '11px', height: '28px' }}
                                                            >
                                                                <option value="">-- Pilih Desa --</option>
                                                                {(subdistrictCache[row.district_id] || []).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                                            </Input>
                                                        </td>

                                                        {/* Category Select (Jenis Rambu) */}
                                                        <td>
                                                            <Input 
                                                                type="select" 
                                                                value={row.categoryId || ''}
                                                                onChange={(e) => updateRow(idx, { categoryId: e.target.value })}
                                                                className={`form-select-sm ${!row.categoryId ? 'border-danger bg-soft-danger bg-opacity-10' : ''}`}
                                                                style={{ fontSize: '11px', height: '28px' }}
                                                            >
                                                                <option value="">-- Pilih Jenis Rambu --</option>
                                                                {categoryOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                                            </Input>
                                                        </td>

                                                        {/* DisasterType Select */}
                                                        <td>
                                                            <Input 
                                                                type="select" 
                                                                value={row.disasterTypeId || ''}
                                                                onChange={(e) => updateRow(idx, { disasterTypeId: e.target.value })}
                                                                className={`form-select-sm ${!row.disasterTypeId ? 'border-danger bg-soft-danger bg-opacity-10' : ''}`}
                                                                style={{ fontSize: '11px', height: '28px' }}
                                                            >
                                                                <option value="">-- Pilih Bencana --</option>
                                                                {disasterTypeOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                                            </Input>
                                                        </td>

                                                        {/* Model Select */}
                                                        <td>
                                                            <Input 
                                                                type="select" 
                                                                value={row.model_id || ''}
                                                                onChange={(e) => updateRow(idx, { model_id: e.target.value })}
                                                                className="form-select-sm"
                                                                style={{ fontSize: '11px', height: '28px' }}
                                                            >
                                                                {modelOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                                            </Input>
                                                        </td>

                                                        {/* CostSource Select */}
                                                        <td>
                                                            <Input 
                                                                type="select" 
                                                                value={row.cost_id || ''}
                                                                onChange={(e) => updateRow(idx, { cost_id: e.target.value })}
                                                                className="form-select-sm"
                                                                style={{ fontSize: '11px', height: '28px' }}
                                                            >
                                                                {costSourceOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                                            </Input>
                                                        </td>

                                                        {/* Year Select */}
                                                        <td>
                                                            <Input 
                                                                type="select" 
                                                                value={row.year}
                                                                onChange={(e) => updateRow(idx, { year: e.target.value })}
                                                                className="form-select-sm text-center"
                                                                style={{ fontSize: '11px', height: '28px' }}
                                                            >
                                                                {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
                                                            </Input>
                                                        </td>

                                                        {/* Simulation Select */}
                                                        <td>
                                                            <Input 
                                                                type="select" 
                                                                value={row.isSimulation}
                                                                onChange={(e) => updateRow(idx, { isSimulation: Number(e.target.value) })}
                                                                className="form-select-sm"
                                                                style={{ fontSize: '11px', height: '28px' }}
                                                            >
                                                                <option value="0">Tidak</option>
                                                                <option value="1">Ya</option>
                                                            </Input>
                                                        </td>

                                                        {/* Description Text */}
                                                        <td>
                                                            <Input 
                                                                type="text" 
                                                                value={row.description}
                                                                onChange={(e) => updateRow(idx, { description: e.target.value })}
                                                                className="form-control-sm"
                                                                style={{ fontSize: '11px', height: '28px' }}
                                                            />
                                                        </td>

                                                        {/* Photo Upload Cell */}
                                                        <td className="text-center">
                                                            <Button 
                                                                color={row.photos && row.photos.length > 0 ? "outline-success" : "outline-secondary"} 
                                                                size="sm"
                                                                className="fw-bold d-flex align-items-center justify-content-center gap-1 mx-auto"
                                                                onClick={() => {
                                                                    setPhotoModalRowIdx(idx);
                                                                    setIsPhotoModalOpen(true);
                                                                }}
                                                                style={{ fontSize: '10px', padding: '3px 8px', height: '26px' }}
                                                            >
                                                                <Camera size={13} />
                                                                <span>Foto ({row.photos.length})</span>
                                                            </Button>
                                                        </td>

                                                        {/* Delete Row Button */}
                                                        <td className="text-center">
                                                            <Button 
                                                                color="danger" 
                                                                outline 
                                                                size="sm" 
                                                                onClick={() => handleDeleteImportRow(idx)}
                                                                style={{ padding: '2px 6px', height: '26px' }}
                                                            >
                                                                <Trash size={13} />
                                                            </Button>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>

                                <div className="d-flex justify-content-end gap-2 border-top pt-3">
                                    <Button color="light" onClick={handleToggleImportModal}>Batal</Button>
                                    <Button 
                                        color="success" 
                                        onClick={handleSaveBulk}
                                        className="fw-bold px-4"
                                    >
                                        <i className="fas fa-check-double me-1"></i> Simpan Semuanya ({parsedRows.length} Rambu)
                                    </Button>
                                </div>
                            </div>
                        )}
                    </ModalBody>
                </Modal>

                {/* Sub Modal: Photo Upload Modal for specific row */}
                <Modal isOpen={isPhotoModalOpen} toggle={() => setIsPhotoModalOpen(false)} size="lg" centered style={{ zIndex: 1070 }}>
                    <ModalHeader toggle={() => setIsPhotoModalOpen(false)} className="bg-light fw-bold">
                        <div className="d-flex align-items-center gap-2">
                            <Camera className="text-primary" size={20} />
                            <span>Upload Foto Rambu (Baris #{photoModalRowIdx + 1})</span>
                        </div>
                    </ModalHeader>
                    <ModalBody className="p-4">
                        {photoModalRowIdx !== null && parsedRows[photoModalRowIdx] && (
                            <div className="d-flex flex-column gap-3">
                                <div className="p-3 bg-light rounded-3">
                                    <Row className="g-2 text-dark small">
                                        <Col md={6}><strong>Kecamatan Excel:</strong> {parsedRows[photoModalRowIdx].excelKecamatan}</Col>
                                        <Col md={6}><strong>Desa Excel:</strong> {parsedRows[photoModalRowIdx].excelDesa}</Col>
                                        <Col md={6}><strong>Latitude:</strong> {parsedRows[photoModalRowIdx].lat}</Col>
                                        <Col md={6}><strong>Longitude:</strong> {parsedRows[photoModalRowIdx].lng}</Col>
                                    </Row>
                                </div>

                                <Label className="fw-bold mb-1">Unggah Foto (Maksimal 4 gambar)</Label>
                                <div className="p-4 rounded-3 border-2 border-dashed border-primary bg-light text-center d-flex flex-column align-items-center gap-2">
                                    <div className="p-2 bg-primary rounded-circle bg-opacity-10 text-primary">
                                        <Upload size={22} />
                                    </div>
                                    <div className="fw-bold small text-dark">Klik atau seret file gambar ke sini untuk mengunggah</div>
                                    <div style={{ maxWidth: '300px', width: '100%' }}>
                                        <Input 
                                            type="file" 
                                            multiple 
                                            accept="image/*"
                                            onChange={handleTempPhotoChange}
                                            disabled={isUploadingPhoto}
                                            className="form-control border-primary form-control-sm"
                                        />
                                    </div>
                                    <span className="text-muted" style={{ fontSize: '11px' }}>
                                        Foto pertama yang diupload otomatis diset sebagai <strong>Foto GPS / Utama (Tipe 1)</strong>.
                                    </span>
                                </div>

                                {isUploadingPhoto && (
                                    <div className="text-center py-2 text-primary d-flex align-items-center justify-content-center gap-1 small">
                                        <Spinner size="sm" color="primary" />
                                        <span>Sedang mengunggah dan memproses data EXIF foto...</span>
                                    </div>
                                )}

                                <div className="mt-3">
                                    <div className="fw-bold text-dark mb-2 small">Preview Upload Gambar ({parsedRows[photoModalRowIdx].photos.length} / 4)</div>
                                    {parsedRows[photoModalRowIdx].photos.length === 0 ? (
                                        <div className="text-center p-3 text-muted border rounded bg-white small">Belum ada foto diunggah. Foto bersifat opsional dan dapat dilengkapi di sistem nanti.</div>
                                    ) : (
                                        <Row className="g-2">
                                            {parsedRows[photoModalRowIdx].photos.map((photo, pIdx) => (
                                                <Col key={pIdx} md={3} sm={6}>
                                                    <div className="card shadow-sm border rounded overflow-hidden h-100 position-relative">
                                                        <img 
                                                            src={photo.url.startsWith('http') 
                                                                ? photo.url 
                                                                : `${import.meta.env.VITE_APP_IMAGE_URL || 'http://localhost:8044/public/'}${photo.url.startsWith('/') ? photo.url.substring(1) : photo.url}`} 
                                                            alt={`Rambu baris #${photoModalRowIdx+1} foto ${pIdx+1}`}
                                                            style={{ height: '110px', objectFit: 'cover', width: '100%' }}
                                                        />
                                                        <div className="p-2 bg-white">
                                                            <div className="fw-bold text-truncate" style={{ fontSize: '10px' }}>
                                                                {pIdx === 0 ? (
                                                                    <span className="badge bg-success bg-opacity-10 text-success d-block text-center py-1">⭐ Foto GPS / Utama</span>
                                                                ) : (
                                                                    <span className="badge bg-secondary bg-opacity-10 text-secondary d-block text-center py-1">Foto Tambahan</span>
                                                                )}
                                                            </div>
                                                            {photo.meta?.gps && (
                                                                <div className="text-muted mt-1 text-truncate" style={{ fontSize: '9px' }}>
                                                                    📍 GPS: {photo.meta.gps.lat.toFixed(5)}, {photo.meta.gps.lng.toFixed(5)}
                                                                </div>
                                                            )}
                                                        </div>
                                                        <button 
                                                            className="btn btn-danger btn-sm rounded-circle p-0 position-absolute d-flex align-items-center justify-content-center shadow-sm"
                                                            style={{ 
                                                                width: '24px', 
                                                                height: '24px', 
                                                                top: '5px', 
                                                                right: '5px', 
                                                                zIndex: 10,
                                                                border: '1.5px solid white' 
                                                            }}
                                                            onClick={() => handleRemoveTempPhoto(photoModalRowIdx, pIdx)}
                                                            title="Hapus gambar ini"
                                                        >
                                                            <Trash size={12} />
                                                        </button>
                                                    </div>
                                                </Col>
                                            ))}
                                        </Row>
                                    )}
                                </div>

                                <div className="d-flex justify-content-end mt-4 border-top pt-3">
                                    <Button 
                                        color="primary" 
                                        disabled={parsedRows[photoModalRowIdx].photos.length === 0}
                                        onClick={() => setIsPhotoModalOpen(false)}
                                        className="fw-bold px-4"
                                    >
                                        Selesai
                                    </Button>
                                </div>
                            </div>
                        )}
                    </ModalBody>
                </Modal>
                
            </div>
        </div>
    );
}

ListRambu.propTypes = {
    preGlobalFilteredRows: PropTypes.any,
};


export default ListRambu;