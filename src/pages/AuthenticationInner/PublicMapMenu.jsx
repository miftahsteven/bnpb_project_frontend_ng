import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import { apiUrl } from '../../lib/env'; // Adjust path if needed
import { useOptions } from '../../hooks/useOptions';

// Icons - checking if lucide-react is available as per package.json, otherwise using boxicons classes
// package.json has "lucide-react": "^0.562.0"
import { Menu, X, Download, FileJson, Info, ShieldAlert, Copy, Check, UserPlus, FileSpreadsheet } from 'lucide-react';

// ... imports
import { Modal, ModalHeader, ModalBody, Button, Nav, NavItem, NavLink, TabContent, TabPane, Row, Col } from 'reactstrap';
import classnames from 'classnames';

const PublicMapMenu = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [apiModal, setApiModal] = useState(false);
  const [downloadModal, setDownloadModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [registrationModal, setRegistrationModal] = useState(false);
  const [email, setEmail] = useState('');
  const [domain, setDomain] = useState('');
  const [institusi, setInstitusi] = useState('');
  const [registrationMessage, setRegistrationMessage] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Download modal filters - using useOptions hook
  const [provId, setProvId] = useState(null);
  const [cityId, setCityId] = useState(null);
  const [districtId, setDistrictId] = useState(null);
  const [subdistrictId, setSubdistrictId] = useState(null);
  const [rambuCount, setRambuCount] = useState(0);
  const [isLoadingCount, setIsLoadingCount] = useState(false);
  
  // Use the same hook as fullmapLogin.jsx
  const { provOptions, cityOptions, districtOptions, subdistrictOptions, loading: locLoading, error: locError } =
    useOptions({ provId, cityId, districtId });

  const publicApiUrl = apiUrl('public');

  // Function to fetch data
  const fetchPublicData = async () => {
    try {
      // API Key is required for public access
      const apiKey = import.meta.env.VITE_PUBLIC_API_KEY || '';
      const res = await fetch(publicApiUrl, {
        headers: {
          'x-api-key': apiKey
        }
      });
      if (!res.ok) throw new Error('Gagal mengambil data');
      const data = await res.json();
      return Array.isArray(data) ? data : (data.data || []);
    } catch (error) {
      console.error("Error fetching public data:", error);
      alert("Gagal mengambil data publik. Silakan coba lagi nanti.");
      return [];
    }
  };

  const handleDownloadExcel = async () => {
    setLoading(true);
    const data = await fetchPublicData();
    if (data.length === 0) {
      setLoading(false);
      return;
    }

    // Filter only published data
    const publishedData = data.filter(item => item.status === 'published' || !item.status); // Assuming default is published if no status

    const worksheet = XLSX.utils.json_to_sheet(publishedData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Rambu Public");
    XLSX.writeFile(workbook, "public-rambu-data.xlsx");
    setLoading(false);
  };

  const toggleApiModal = () => setApiModal(!apiModal);

  const toggleDownloadModal = () => {
    const newState = !downloadModal;
    setDownloadModal(newState);
    
    if (!newState) {
      // Reset filters when closing
      setProvId(null);
      setCityId(null);
      setDistrictId(null);
      setSubdistrictId(null);
      setRambuCount(0);
    }
  };

  const toggleRegistrationModal = () => {
    setRegistrationModal(!registrationModal);
    if (registrationModal) {
      // Reset form when closing
      setEmail('');
      setDomain('');
      setInstitusi('');
      setRegistrationMessage(null);
    }
  };

  const handleRegistrationSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setRegistrationMessage(null);

    // Validate domain format (basic domain validation)
    const domainRegex = /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;
    if (!domainRegex.test(domain)) {
      setRegistrationMessage({ type: 'error', text: 'Format domain tidak valid. Contoh: example.com' });
      setIsSubmitting(false);
      return;
    }

    try {
      const response = await fetch(`${apiUrl('')}public/registrasi`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ email, domain, institusi })
      });

      const data = await response.json();

      if (response.ok) {
        setRegistrationMessage({ type: 'success', text: data.message });
        setEmail('');
        setDomain('');
        setInstitusi('');
      } else {
        setRegistrationMessage({ type: 'error', text: data.message || 'Registration failed' });
      }
    } catch (error) {
      setRegistrationMessage({ type: 'error', text: 'Failed to connect to server' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle province selection
  const handleProvinceChange = async (e) => {
    const newProvId = e.target.value ? Number(e.target.value) : null;
    setProvId(newProvId);
    setCityId(null);
    setDistrictId(null);
    setSubdistrictId(null);
    
    if (newProvId) {
      await fetchRambuCount(newProvId);
    } else {
      setRambuCount(0);
    }
  };

  const handleCityChange = async (e) => {
    const newCityId = e.target.value ? Number(e.target.value) : null;
    setCityId(newCityId);
    setDistrictId(null);
    setSubdistrictId(null);
    
    if (newCityId && provId) {
      await fetchRambuCount(provId, newCityId);
    } else if (provId) {
      await fetchRambuCount(provId);
    }
  };

  const handleDistrictChange = async (e) => {
    const newDistrictId = e.target.value ? Number(e.target.value) : null;
    setDistrictId(newDistrictId);
    setSubdistrictId(null);
    
    if (provId) {
      await fetchRambuCount(provId, cityId, newDistrictId);
    }
  };

  const handleSubdistrictChange = async (e) => {
    const newSubdistrictId = e.target.value ? Number(e.target.value) : null;
    setSubdistrictId(newSubdistrictId);
    
    if (provId) {
      await fetchRambuCount(provId, cityId, districtId, newSubdistrictId);
    }
  };

  const fetchRambuCount = async (provId, cityId = null, districtId = null, subdistrictId = null) => {
    setIsLoadingCount(true);
    try {
      const baseUrl = publicApiUrl.replace(/\/rambu\/?$/, '');
      let url = `${baseUrl}/rambu/count?provinsi_id=${provId}`;
      if (cityId) url += `&city_id=${cityId}`;
      
      const apiKey = import.meta.env.VITE_PUBLIC_API_KEY || '';
      const res = await fetch(url, {
        headers: { 'x-api-key': apiKey }
      });
      
      // Handle rate limiting
      if (res.status === 429) {
        console.warn('Rate limit exceeded. Please try again in a moment.');
        setRambuCount(0);
        setIsLoadingCount(false);
        return;
      }
      
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      
      const data = await res.json();
      setRambuCount(data.count || 0);
    } catch (error) {
      console.error('Error fetching rambu count:', error);
      setRambuCount(0);
    } finally {
      setIsLoadingCount(false);
    }
  };

  const handleFilteredDownload = async () => {
    if (!provId) return;
    
    setLoading(true);
    try {
      let url = `${publicApiUrl}/rambu-excel?provinsi_id=${provId}`;
      if (cityId) url += `&city_id=${cityId}`;
      
      const apiKey = import.meta.env.VITE_PUBLIC_API_KEY || '';
      const res = await fetch(url, {
        headers: { 'x-api-key': apiKey }
      });
      const result = await res.json();
      const data = result.data || [];
      
      if (data.length === 0) {
        alert('Tidak ada data untuk filter yang dipilih');
        setLoading(false);
        return;
      }

      const worksheet = XLSX.utils.json_to_sheet(data);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Rambu Filtered");
      
      const provinceName = provOptions.find(p => p.value == provId)?.label || 'Unknown';
      const fileName = `rambu-${provinceName.replace(/\s+/g, '-')}.xlsx`;
      XLSX.writeFile(workbook, fileName);
      
      setLoading(false);
      toggleDownloadModal();
    } catch (error) {
      console.error('Error downloading:', error);
      alert('Gagal mengunduh data');
      setLoading(false);
    }
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(publicApiUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <>
      <div style={{ position: 'absolute', top: 20, left: 20, zIndex: 1000 }}>
        {/* Floating Toggle Button */}
        <div 
          onClick={() => setIsOpen(!isOpen)}
          style={{
            height: 45,
            padding: '0 20px',
            borderRadius: '30px', 
            backgroundColor: '#ea580c', // BNPB Orange color (vibrant orange)
            // backdropFilter: 'blur(10px)', // Remove blur for button to make it solid/clear
            border: '1px solid rgba(255, 255, 255, 0.2)',
            boxShadow: '0 4px 12px 0 rgba(234, 88, 12, 0.4)', // Orange shadow
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            cursor: 'pointer',
            transition: 'all 0.3s ease',
            color: '#fff',
            gap: '10px'
          }}
          className="floating-menu-btn"
          role="button"
        >
          <span style={{ fontWeight: 600, fontSize: '14px' }}>Menu Pengguna Publik</span>
          {isOpen ? <X size={20} /> : <Menu size={20} />}
        </div>

        {/* Sidebar / Drawer */}
        <div
          style={{
            position: 'absolute',
            top: 60,
            left: 0,
            width: isOpen ? 300 : 0,
            height: isOpen ? 'auto' : 0,
            overflow: 'hidden',
            backgroundColor: 'rgba(255, 255, 255, 0.92)', // High opacity
            backdropFilter: 'blur(10px)',
            borderRadius: 15,
            border: '1px solid rgba(255, 255, 255, 0.5)',
            boxShadow: '0 8px 32px 0 rgba(31, 38, 135, 0.15)',
            transition: 'all 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275)', // Bouncy effect
            opacity: isOpen ? 1 : 0,
            display: 'flex',
            flexDirection: 'column',
            color: '#333', // Darker text for better contrast on whiteish bg
            padding: isOpen ? '20px' : 0,
          }}
        >
          {isOpen && (
            <>
              <h5 className="mb-4 font-size-16 text-dark border-bottom pb-2" style={{ borderColor: 'rgba(0,0,0,0.1)' }}>
                Akses Publik
              </h5>

              <div className="d-flex flex-column gap-3">
                {/* Menu Item: Download Excel */}
                <div 
                  className="p-3 rounded d-flex align-items-center gap-3" 
                  style={{ 
                    backgroundColor: 'rgba(0,0,0,0.05)', 
                    cursor: !loading ? 'pointer' : 'wait',
                    transition: 'background 0.2s',
                  }}
                  onClick={!loading ? toggleDownloadModal : undefined}
                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'rgba(0,0,0,0.1)'}
                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'rgba(0,0,0,0.05)'}
                >
                  <div className="bg-success bg-opacity-75 p-2 rounded-circle text-white">
                    <Download size={20} />
                  </div>
                  <div>
                    <h6 className="m-0 text-dark font-size-14">Download Excel</h6>
                    <small className="text-muted" style={{ fontSize: '11px' }}>Filter & Download .xlsx</small>
                  </div>
                </div>

                {/* Menu Item: Open API Modal */}
                <div 
                  className="p-3 rounded d-flex align-items-center gap-3" 
                  style={{ 
                    backgroundColor: 'rgba(0,0,0,0.05)', 
                    cursor: 'pointer',
                    transition: 'background 0.2s',
                  }}
                  onClick={toggleApiModal}
                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'rgba(0,0,0,0.1)'}
                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'rgba(0,0,0,0.05)'}
                >
                  <div className="bg-warning bg-opacity-75 p-2 rounded-circle text-white">
                    <FileJson size={20} />
                  </div>
                  <div>
                    <h6 className="m-0 text-dark font-size-14">Akses JSON (Open API)</h6>
                    <small className="text-muted" style={{ fontSize: '11px' }}>Dokumentasi & Integrasi</small>
                  </div>
                </div>

                {/* Menu Item: About */}
                <div className="mt-2 text-muted" style={{ fontSize: '13px', lineHeight: '1.4' }}>
                  <div className="d-flex align-items-start gap-2 mb-2">
                    <Info size={16} className="mt-1 flex-shrink-0 text-info" />
                    <div>
                      <strong className="text-dark">Tentang Aplikasi</strong>
                      <p className="mb-1">
                        Sistem Informasi Manajemen Rambu Bencana BNPB. Data yang dipublikasikan dapat digunakan secara gratis tanpa izin (Open Data).
                      </p>
                    </div>
                  </div>
                </div>

                {/* Security Disclaimer */}
                <div className="mt-3 p-2 rounded border border-danger border-opacity-25" style={{ backgroundColor: 'rgba(220, 53, 69, 0.05)' }}>
                  <div className="d-flex align-items-start gap-2">
                    <ShieldAlert size={18} className="text-danger mt-1 flex-shrink-0" />
                    <small className="text-muted" style={{ fontSize: '11px' }}>
                      <strong className="text-danger">Keamanan & Tanggung Jawab</strong><br/>
                      Penggunaan data publik menjadi tanggung jawab pengguna sepenuhnya. Kami memantau anomali akses demi keamanan sistem.
                    </small>
                  </div>
                </div>

              </div>
            </>
          )}
        </div>
      </div>

      {/* Open API Documentation Modal */}
      <Modal 
        isOpen={apiModal} 
        toggle={toggleApiModal} 
        size="lg" 
        centered
        contentClassName="border-0 shadow-lg"
        style={{ maxWidth: '80%', width: '80%' }} 
      >
        <ModalHeader toggle={toggleApiModal} className="border-bottom-0 bg-light">
          <div className="d-flex align-items-center gap-2">
            <FileJson className="text-warning" size={24} />
            <span className="fw-bold text-dark">Open API Data Rambu BNPB</span>
          </div>
        </ModalHeader>
        <ModalBody className="p-0" style={{ backgroundColor: '#f8f9fa' }}>
            <div className="p-4 bg-white border-bottom">
                <div className="alert alert-info border-0 d-flex gap-3 m-0" role="alert">
                    <Info className="flex-shrink-0" size={20} />
                    <div style={{ fontSize: '13px' }}>
                    Layanan ini menyediakan akses data Rambu Bencana secara publik dalam format JSON. 
                    Anda dapat menggunakannya untuk integrasi sistem pihak ketiga, penelitian, atau analisis data kebencanaan.
                    </div>
                </div>
            </div>

            <div className="p-4">
                <ApiTabs publicApiUrl={publicApiUrl} toggleRegistrationModal={toggleRegistrationModal} />
            </div>
        </ModalBody>
      </Modal>

      {/* Registration Modal */}
      <Modal 
        isOpen={registrationModal} 
        toggle={toggleRegistrationModal} 
        centered
        contentClassName="border-0 shadow-lg"
      >
        <ModalHeader toggle={toggleRegistrationModal} className="border-bottom-0 bg-light">
          <div className="d-flex align-items-center gap-2">
            <UserPlus className="text-primary" size={24} />
            <span className="fw-bold text-dark">Registrasi API Key</span>
          </div>
        </ModalHeader>
        <ModalBody className="p-4">
          <p className="text-muted mb-3">
            Masukkan informasi Anda untuk mendapatkan API Key. Key akan dikirimkan ke email Anda.
          </p>
          
          <form onSubmit={handleRegistrationSubmit}>
            <div className="mb-3">
              <label htmlFor="email" className="form-label">Email Address <span className="text-danger">*</span></label>
              <input
                type="email"
                className="form-control"
                id="email"
                placeholder="nama@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={isSubmitting}
              />
            </div>

            <div className="mb-3">
              <label htmlFor="domain" className="form-label">Domain <span className="text-danger">*</span></label>
              <input
                type="text"
                className="form-control"
                id="domain"
                placeholder="example.com"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                required
                disabled={isSubmitting}
              />
              <small className="text-muted">Contoh: example.com atau subdomain.example.com</small>
            </div>

            <div className="mb-3">
              <label htmlFor="institusi" className="form-label">Institusi <span className="text-danger">*</span></label>
              <input
                type="text"
                className="form-control"
                id="institusi"
                placeholder="Nama Institusi/Organisasi"
                value={institusi}
                onChange={(e) => setInstitusi(e.target.value)}
                required
                disabled={isSubmitting}
              />
            </div>

            {registrationMessage && (
              <div className={`alert ${registrationMessage.type === 'success' ? 'alert-success' : 'alert-danger'} border-0`}>
                {registrationMessage.text}
              </div>
            )}

            <div className="d-flex gap-2 justify-content-end">
              <Button 
                color="secondary" 
                onClick={toggleRegistrationModal}
                disabled={isSubmitting}
              >
                Batal
              </Button>
              <Button 
                color="primary" 
                type="submit"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Mengirim...' : 'Daftar'}
              </Button>
            </div>
          </form>
        </ModalBody>
      </Modal>

      {/* Download Excel Modal */}
      <Modal 
        isOpen={downloadModal} 
        toggle={toggleDownloadModal} 
        centered
        contentClassName="border-0 shadow-lg"
        style={{ maxWidth: '40%', width: '40%' }}
      >
        <ModalHeader toggle={toggleDownloadModal} className="border-bottom-0 bg-light">
          <div className="d-flex align-items-center gap-2">
            <Download className="text-success" size={24} />
            <span className="fw-bold text-dark">Download Data Rambu</span>
          </div>
        </ModalHeader>
        <ModalBody className="p-4">
          <p className="text-muted mb-3">
            Pilih filter lokasi untuk mengunduh data rambu dalam format Excel.
          </p>
          
          <div className="mb-3">
            <label htmlFor="province" className="form-label">Provinsi <span className="text-danger">*</span></label>
            <select
              className="form-select"
              id="province"
              value={provId || ''}
              onChange={handleProvinceChange}
              disabled={locLoading.prov}
            >
              <option value="">-- Pilih Provinsi --</option>
              {provOptions.map(prov => (
                <option key={prov.value} value={prov.value}>{prov.label}</option>
              ))}
            </select>
          </div>

          {provId && cityOptions.length > 0 && (
            <div className="mb-3">
              <label htmlFor="city" className="form-label">Kota/Kabupaten</label>
              <select
                className="form-select"
                id="city"
                value={cityId || ''}
                onChange={handleCityChange}
                disabled={locLoading.city}
              >
                <option value="">-- Semua Kota/Kabupaten --</option>
                {cityOptions.map(city => (
                  <option key={city.value} value={city.value}>{city.label}</option>
                ))}
              </select>
            </div>
          )}

          {provId && (
            <div className="alert alert-info border-0 d-flex align-items-center gap-2 mb-3">
              <Info size={18} />
              <div>
                <strong>Total Rambu:</strong> {isLoadingCount ? 'Memuat...' : `${rambuCount} data`}
              </div>
            </div>
          )}

          <div className="d-flex gap-2 justify-content-end">
            <Button 
              color="secondary" 
              onClick={toggleDownloadModal}
            >
              Batal
            </Button>
            <Button 
              color="success" 
              onClick={handleFilteredDownload}
              disabled={!provId || loading || rambuCount === 0}
              className="d-flex align-items-center gap-2"
            >
              <FileSpreadsheet size={18} />
              {loading ? 'Mengunduh...' : 'Download Excel'}
            </Button>
          </div>
        </ModalBody>
      </Modal>

    </>
  );
};

const ApiTabs = ({ publicApiUrl, toggleRegistrationModal }) => {
    const [activeTab, setActiveTab] = useState('1');
    const baseUrl = publicApiUrl.replace(/\/rambu\/?$/, ''); 

    const toggle = tab => {
        if (activeTab !== tab) setActiveTab(tab);
    }

    return (
        <div>
            <Nav tabs className="nav-tabs-custom mb-4">
                <NavItem>
                    <NavLink
                        className={classnames({ active: activeTab === '1' })}
                        onClick={() => { toggle('1'); }}
                        style={{ cursor: 'pointer' }}
                    >
                        1. Data Rambu
                    </NavLink>
                </NavItem>
                <NavItem>
                    <NavLink
                        className={classnames({ active: activeTab === '2' })}
                        onClick={() => { toggle('2'); }}
                        style={{ cursor: 'pointer' }}
                    >
                        2. Master Provinsi
                    </NavLink>
                </NavItem>
                <NavItem>
                    <NavLink
                        className={classnames({ active: activeTab === '3' })}
                        onClick={() => { toggle('3'); }}
                        style={{ cursor: 'pointer' }}
                    >
                        3. Master Kota/Kab
                    </NavLink>
                </NavItem>
            </Nav>

            <TabContent activeTab={activeTab}>
                <TabPane tabId="1">
                    <ApiDocSection 
                        method="GET"
                        url={`${baseUrl}/rambu`}
                        description="Mengambil data sebaran rambu bencana dengan filter opsional."
                        headers={[{key: 'x-api-key', value: import.meta.env.VITE_PUBLIC_API_KEY || 'your_api_key_here', desc: 'Secure Key (Wajib)'}]}
                        params={[
                            { name: 'provinsi_id', type: 'integer', desc: 'Filter berdasarkan ID Provinsi' },
                            { name: 'city_id', type: 'integer', desc: 'Filter berdasarkan ID Kota/Kabupaten' },
                        ]}
                        toggleRegistrationModal={toggleRegistrationModal}
                        exampleResponse={`{
  "success": true,
  "count": 50,
  "data": [
    {
      "id": 1024,
      "name": "Rambu Jalur Evakuasi",
      "address": null,
      "latitude": -6.1751,
      "longitude": 106.8650,
      "province": "DKI Jakarta",
      "city": "Jakarta Pusat",
      "district": "Gambir",
      "subdistrict": "Gambir",
      "category": "Evakuasi",
      "condition": null,
      "published_at": "2025-01-20T10:00:00Z"
    },
    ...
  ]
}`}
                    />
                </TabPane>
                <TabPane tabId="2">
                     <ApiDocSection 
                        method="GET"
                        url={`${baseUrl}/provinces`}
                        description="Mengambil daftar seluruh provinsi di Indonesia."
                        headers={[{key: 'x-api-key', value: import.meta.env.VITE_PUBLIC_API_KEY || 'your_api_key_here', desc: 'Secure Key (Wajib)'}]}
                        params={[]}
                        toggleRegistrationModal={toggleRegistrationModal}
                        exampleResponse={`{
  "success": true,
  "data": [
    {
      "id": 11,
      "name": "ACEH"
    },
    {
      "id": 12,
      "name": "SUMATERA UTARA"
    },
    ...
  ]
}`}
                    />
                </TabPane>
                <TabPane tabId="3">
                    <ApiDocSection 
                        method="GET"
                        url={`${baseUrl}/cities`}
                        description="Mengambil daftar kota/kabupaten berdasarkan provinsi."
                        headers={[{key: 'x-api-key', value: import.meta.env.VITE_PUBLIC_API_KEY || 'your_api_key_here', desc: 'Secure Key (Wajib)'}]}
                        params={[
                            { name: 'prov_id', type: 'integer', required: true, desc: 'ID Provinsi (Wajib)' }
                        ]}
                        toggleRegistrationModal={toggleRegistrationModal}
                        exampleResponse={`{
  "success": true,
  "data": [
    {
      "id": 1101,
      "name": "KAB. SIMEULUE",
      "province_id": 11
    },
    ...
  ]
}`}
                    />
                </TabPane>
            </TabContent>
        </div>
    );
}

const ApiDocSection = ({ method, url, description, params = [], headers = [], exampleResponse, toggleRegistrationModal }) => {
    const [copied, setCopied] = useState(false);

    const copyToClipboard = () => {
        navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    return (
        <div className="bg-white rounded">
            <h6 className="fw-bold mb-3 d-flex align-items-center gap-2">
                <span className={`badge ${method === 'GET' ? 'bg-primary' : 'bg-success'} rounded-pill`}>{method}</span> 
                Endpoint URL
            </h6>
            
            <div className="d-flex align-items-center gap-2 bg-light p-3 rounded border mb-3">
                <code className="text-dark flex-grow-1" style={{ fontSize: '13px', wordBreak: 'break-all' }}>
                {url}
                </code>
                <Button 
                    color="light" 
                    size="sm" 
                    className="border d-flex align-items-center gap-1"
                    onClick={copyToClipboard}
                >
                    {copied ? <Check size={14} className="text-success" /> : <Copy size={14} />}
                    {copied ? 'Copied' : 'Copy'}
                </Button>
            </div>

            <p className="text-muted small mb-4">{description}</p>
            
            {headers.length > 0 && (
                <div className="mb-4">
                    <h6 className="font-size-13 fw-bold text-muted mb-2">Headers</h6>
                    <div className="table-responsive">
                        <table className="table table-sm table-bordered font-size-12 mb-0">
                            <thead className="table-light">
                            <tr>
                                <th style={{width: '150px'}}>Key</th>
                                <th style={{width: '200px'}}>Value (Example)</th>
                                <th>Description</th>
                            </tr>
                            </thead>
                            <tbody>
                                {headers.map((h, idx) => (
                                    <tr key={idx}>
                                        <td><code>{h.key}</code></td>
                                        <td>
                                            <div className="d-flex align-items-center justify-content-between">
                                                {/* <code className="text-muted">{h.value}</code> */}
                                                {h.key === 'x-api-key' && toggleRegistrationModal && (
                                                    <div 
                                                        className="d-flex align-items-center gap-1 text-primary" 
                                                        style={{ cursor: 'pointer', fontSize: '11px' }}
                                                        onClick={toggleRegistrationModal}
                                                    >
                                                        <UserPlus size={14} />
                                                        <span>key terdaftar*</span>                                                        
                                                    </div>
                                                )}
                                                <span className="text-muted">Klik Untuk Registrasi</span>
                                            </div>
                                        </td>
                                        <td>{h.desc}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
            
            {params.length > 0 && (
                <div className="mb-4">
                    <h6 className="font-size-13 fw-bold text-muted mb-2">Parameters (Query String)</h6>
                    <div className="table-responsive">
                        <table className="table table-sm table-bordered font-size-12 mb-0">
                            <thead className="table-light">
                            <tr>
                                <th style={{width: '120px'}}>Parameter</th>
                                <th style={{width: '80px'}}>Type</th>
                                <th style={{width: '80px'}}>Required</th>
                                <th>Description</th>
                            </tr>
                            </thead>
                            <tbody>
                                {params.map((p, idx) => (
                                    <tr key={idx}>
                                        <td><code>{p.name}</code></td>
                                        <td>{p.type}</td>
                                        <td>
                                            {p.required ? 
                                                <span className="badge bg-danger bg-opacity-10 text-danger border border-danger border-opacity-25">Yes</span> : 
                                                <span className="badge bg-secondary bg-opacity-10 text-secondary border border-secondary border-opacity-25">Optional</span>
                                            }
                                        </td>
                                        <td>{p.desc}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            <div>
                <h6 className="font-size-13 fw-bold text-muted mb-2">Response Example (JSON)</h6>
                <div className="bg-dark p-3 rounded position-relative">
                    <pre className="text-white m-0" style={{ fontSize: '12px', maxHeight: '300px', overflowY: 'auto' }}>
                        {exampleResponse}
                    </pre>
                </div>
            </div>
        </div>
    )
}

export default PublicMapMenu;
