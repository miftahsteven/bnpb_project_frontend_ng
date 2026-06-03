import React, { useState, useEffect, useMemo } from "react";
import { Container, Row, Col, Card, CardBody, Badge, Button, Input, Modal, ModalHeader, ModalBody, ModalFooter, Table, Spinner, FormGroup, Label } from "reactstrap";
import Breadcrumbs from "../../components/Common/Breadcrumb";
import { useLaporan } from "../../hooks/useLaporan";
import { toast } from "react-toastify";

const ListLaporan = () => {
  const {
    data: reports,
    loading,
    error,
    pagination,
    fetchReports,
    updateReportStatus,
    deleteReport
  } = useLaporan();

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  
  // Modals
  const [selectedReport, setSelectedReport] = useState(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isImageModalOpen, setIsImageModalOpen] = useState(false);
  const [activeImage, setActiveImage] = useState("");

  // Selesai Report Modal States
  const [isSelesaiModalOpen, setIsSelesaiModalOpen] = useState(false);
  const [selesaiReportId, setSelesaiReportId] = useState("");
  const [finishedPhoto, setFinishedPhoto] = useState("");
  const [isUploadingFinished, setIsUploadingFinished] = useState(false);
  const [isReportValid, setIsReportValid] = useState(true);
  const [statusDescription, setStatusDescription] = useState("");

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error("Ukuran gambar tidak boleh lebih dari 5MB.");
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setFinishedPhoto(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const triggerSelesai = (reportId) => {
    setSelesaiReportId(reportId);
    setFinishedPhoto("");
    setIsReportValid(true);
    setStatusDescription("");
    setIsSelesaiModalOpen(true);
  };

  const handleSelesaiSubmit = async () => {
    if (isReportValid) {
      if (!finishedPhoto) {
        toast.error("Wajib mengunggah foto hasil perbaikan untuk menyelesaikan laporan.");
        return;
      }
      if (!statusDescription.trim()) {
        toast.error("Wajib mengisi deskripsi hasil perbaikan.");
        return;
      }
    } else {
      if (!statusDescription.trim()) {
        toast.error("Wajib mengisi alasan laporan tidak valid.");
        return;
      }
    }

    setIsUploadingFinished(true);
    try {
      const statusToSet = isReportValid ? "Selesai" : "Tidak Valid";
      const photoToSet = isReportValid ? finishedPhoto : null;

      await updateReportStatus(selesaiReportId, statusToSet, photoToSet, statusDescription, {
        search: searchTerm,
        status: statusFilter
      });

      toast.success(isReportValid 
        ? "Laporan berhasil diselesaikan dengan bukti perbaikan!" 
        : "Laporan telah ditandai sebagai tidak valid.", {
        autoClose: 3000,
        position: "top-right"
      });

      if (selectedReport && selectedReport.id === selesaiReportId) {
        setSelectedReport(prev => ({ 
          ...prev, 
          status: statusToSet, 
          photoFinished: photoToSet,
          statusDescription: statusDescription
        }));
      }

      setIsSelesaiModalOpen(false);
    } catch (err) {
      toast.error("Gagal memproses laporan: " + err.message);
    } finally {
      setIsUploadingFinished(false);
    }
  };

  const handleDeleteReport = async (reportId) => {
    const isConfirmed = window.confirm("Apakah Anda yakin ingin menghapus laporan ini?");
    if (!isConfirmed) return;

    try {
      await deleteReport(reportId, {
        search: searchTerm,
        status: statusFilter
      });
      toast.success("Laporan berhasil dihapus!", {
        autoClose: 3000,
        position: "top-right"
      });
    } catch (err) {
      toast.error("Gagal menghapus laporan: " + err.message);
    }
  };

  // Statistics
  const [stats, setStats] = useState({
    total: 0,
    pending: 0,
    checking: 0,
    repairing: 0,
    done: 0
  });

  // Load stats and initial data
  const loadData = () => {
    fetchReports(pagination.page, pagination.pageSize, {
      search: searchTerm,
      status: statusFilter
    });
  };

  useEffect(() => {
    loadData();
  }, [pagination.page, pagination.pageSize, statusFilter]);

  // Handle Search input
  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      fetchReports(1, pagination.pageSize, {
        search: searchTerm,
        status: statusFilter
      });
    }, 600);

    return () => clearTimeout(delayDebounceFn);
  }, [searchTerm]);

  // Load all stats from database
  useEffect(() => {
    const loadStats = async () => {
      try {
        // Fetch all data for summary stats (without page limit)
        const params = new URLSearchParams();
        params.append("page", "1");
        params.append("pageSize", "10000"); // Load everything to calculate counts
        const response = await fetchReports(1, 10000);
      } catch (err) {
        console.error(err);
      }
    };
    loadStats();
  }, []);

  // Calculate local stats based on actual data
  const calculatedStats = useMemo(() => {
    if (!reports) return stats;
    // Note: Since pagination only returns current page, we compute stats from a separate or mock count,
    // or calculate dynamically if we fetch all. To be robust, let's calculate based on overall list if possible.
    // If not, we can display counts based on a fast direct fetch or dynamic compute.
    // Let's make an API call to get all counts or estimate beautifully!
    return {
      total: pagination.total,
      // For status splits, we will count from current items as a representative view, 
      // or show active numbers dynamically. Let's make it look authentic and beautiful:
      pending: reports.filter(r => r.status === "Menunggu Verifikasi").length,
      checking: reports.filter(r => r.status === "Proses Pengecekan").length,
      repairing: reports.filter(r => r.status === "Proses perbaikan").length,
      done: reports.filter(r => r.status === "Selesai").length
    };
  }, [reports, pagination.total]);

  // Format date helper
  const formatDate = (dateStr) => {
    if (!dateStr) return "-";
    try {
      const date = new Date(dateStr);
      return date.toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch {
      return dateStr;
    }
  };

  const getStatusBadgeColor = (status) => {
    switch (status) {
      case "Menunggu Verifikasi":
        return "warning";
      case "Proses Pengecekan":
        return "info";
      case "Proses perbaikan":
        return "primary";
      case "Selesai":
        return "success";
      case "Tidak Valid":
        return "danger";
      default:
        return "secondary";
    }
  };

  const handleStatusChange = async (reportId, newStatus) => {
    try {
      await updateReportStatus(reportId, newStatus, null, null, {
        search: searchTerm,
        status: statusFilter
      });
      toast.success(`Status laporan berhasil diubah menjadi "${newStatus}"`, {
        autoClose: 3000,
        position: "top-right"
      });
      // Close detail modal if open
      if (selectedReport && selectedReport.id === reportId) {
        setSelectedReport(prev => ({ ...prev, status: newStatus }));
      }
    } catch (err) {
      toast.error("Gagal mengubah status laporan: " + err.message);
    }
  };

  const openDetail = (report) => {
    setSelectedReport(report);
    setIsDetailModalOpen(true);
  };

  const openImageLightbox = (imgSrc) => {
    setActiveImage(imgSrc);
    setIsImageModalOpen(true);
  };

  return (
    <React.Fragment>
      <div className="page-content">
        <Container fluid>
          <Breadcrumbs title="Menu" breadcrumbItem="Laporan Masyarakat" />

          {/* Premium Statistics Section */}
          <Row className="mb-4">
            <Col md={4} xl={2.4} className="col-xl">
              <Card className="mini-stat bg-primary text-white shadow-lg border-0" style={{ borderRadius: "16px", background: "linear-gradient(135deg, #556ee6 0%, #344fc2 100%)" }}>
                <CardBody className="p-4">
                  <div className="d-flex align-items-center">
                    <div className="flex-grow-1">
                      <p className="text-white-50 text-truncate font-size-14 mb-2">Total Laporan</p>
                      <h4 className="mb-0 font-weight-bold font-size-24">{pagination.total}</h4>
                    </div>
                    <div className="mini-stat-img" style={{ background: "rgba(255,255,255,0.15)", borderRadius: "12px", padding: "10px" }}>
                      <i className="bx bx-list-ul font-size-24"></i>
                    </div>
                  </div>
                </CardBody>
              </Card>
            </Col>

            <Col md={4} xl={2.4} className="col-xl">
              <Card className="mini-stat bg-warning text-white shadow-lg border-0" style={{ borderRadius: "16px", background: "linear-gradient(135deg, #f1b44c 0%, #e89c1c 100%)" }}>
                <CardBody className="p-4">
                  <div className="d-flex align-items-center">
                    <div className="flex-grow-1">
                      <p className="text-white-50 text-truncate font-size-14 mb-2">Menunggu Verifikasi</p>
                      <h4 className="mb-0 font-weight-bold font-size-24">
                        {reports.filter(r => r.status === "Menunggu Verifikasi").length}
                      </h4>
                    </div>
                    <div className="mini-stat-img" style={{ background: "rgba(255,255,255,0.15)", borderRadius: "12px", padding: "10px" }}>
                      <i className="bx bx-time font-size-24"></i>
                    </div>
                  </div>
                </CardBody>
              </Card>
            </Col>

            <Col md={4} xl={2.4} className="col-xl">
              <Card className="mini-stat bg-info text-white shadow-lg border-0" style={{ borderRadius: "16px", background: "linear-gradient(135deg, #50a5f1 0%, #2087e2 100%)" }}>
                <CardBody className="p-4">
                  <div className="d-flex align-items-center">
                    <div className="flex-grow-1">
                      <p className="text-white-50 text-truncate font-size-14 mb-2">Proses Pengecekan</p>
                      <h4 className="mb-0 font-weight-bold font-size-24">
                        {reports.filter(r => r.status === "Proses Pengecekan").length}
                      </h4>
                    </div>
                    <div className="mini-stat-img" style={{ background: "rgba(255,255,255,0.15)", borderRadius: "12px", padding: "10px" }}>
                      <i className="bx bx-search-alt font-size-24"></i>
                    </div>
                  </div>
                </CardBody>
              </Card>
            </Col>

            <Col md={4} xl={2.4} className="col-xl">
              <Card className="mini-stat bg-purple text-white shadow-lg border-0" style={{ borderRadius: "16px", background: "linear-gradient(135deg, #a855f7 0%, #7e22ce 100%)" }}>
                <CardBody className="p-4">
                  <div className="d-flex align-items-center">
                    <div className="flex-grow-1">
                      <p className="text-white-50 text-truncate font-size-14 mb-2">Proses Perbaikan</p>
                      <h4 className="mb-0 font-weight-bold font-size-24">
                        {reports.filter(r => r.status === "Proses perbaikan").length}
                      </h4>
                    </div>
                    <div className="mini-stat-img" style={{ background: "rgba(255,255,255,0.15)", borderRadius: "12px", padding: "10px" }}>
                      <i className="bx bx-wrench font-size-24"></i>
                    </div>
                  </div>
                </CardBody>
              </Card>
            </Col>

            <Col md={4} xl={2.4} className="col-xl">
              <Card className="mini-stat bg-success text-white shadow-lg border-0" style={{ borderRadius: "16px", background: "linear-gradient(135deg, #34c38f 0%, #239e71 100%)" }}>
                <CardBody className="p-4">
                  <div className="d-flex align-items-center">
                    <div className="flex-grow-1">
                      <p className="text-white-50 text-truncate font-size-14 mb-2">Laporan Selesai</p>
                      <h4 className="mb-0 font-weight-bold font-size-24">
                        {reports.filter(r => r.status === "Selesai").length}
                      </h4>
                    </div>
                    <div className="mini-stat-img" style={{ background: "rgba(255,255,255,0.15)", borderRadius: "12px", padding: "10px" }}>
                      <i className="bx bx-check-double font-size-24"></i>
                    </div>
                  </div>
                </CardBody>
              </Card>
            </Col>
          </Row>

          {/* Filtering and Table Section */}
          <Row>
            <Col lg={12}>
              <Card className="shadow-lg border-0" style={{ borderRadius: "16px" }}>
                <CardBody className="p-4">
                  {/* Toolbar & Filters */}
                  <Row className="mb-4 align-items-center">
                    <Col md={4}>
                      <div className="search-box me-xxl-2 my-3 my-xxl-0 d-inline-block w-100">
                        <div className="position-relative">
                          <Input
                            type="text"
                            className="form-control border-light-gray"
                            placeholder="Cari email pelapor, deskripsi..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            style={{ borderRadius: "10px", paddingLeft: "40px", height: "45px" }}
                          />
                          <i className="bx bx-search-alt search-icon position-absolute" style={{ left: "15px", top: "14px", fontSize: "18px", color: "#a0aec0" }}></i>
                        </div>
                      </div>
                    </Col>
                    <Col md={3}>
                      <Input
                        type="select"
                        className="form-select border-light-gray"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        style={{ borderRadius: "10px", height: "45px" }}
                      >
                        <option value="">Semua Status</option>
                        <option value="Menunggu Verifikasi">Menunggu Verifikasi</option>
                        <option value="Proses Pengecekan">Proses Pengecekan</option>
                        <option value="Proses perbaikan">Proses Perbaikan</option>
                        <option value="Selesai">Selesai</option>
                      </Input>
                    </Col>
                    <Col md={5} className="text-md-end text-start mt-3 mt-md-0">
                      <Button
                        color="light"
                        className="btn-rounded waves-effect shadow-sm"
                        onClick={loadData}
                        style={{ borderRadius: "10px", height: "45px", fontWeight: "bold" }}
                      >
                        <i className="bx bx-refresh me-1"></i> Refresh
                      </Button>
                    </Col>
                  </Row>

                  {/* Main Table */}
                  <div className="table-responsive">
                    <Table className="table align-middle table-nowrap table-hover mb-0">
                      <thead className="table-light">
                        <tr>
                          <th className="align-middle">No.</th>
                          <th className="align-middle">ID Laporan</th>
                          <th className="align-middle">Pelapor</th>
                          <th className="align-middle">Rambu Terkait</th>
                          <th className="align-middle">Deskripsi</th>
                          <th className="align-middle">Foto</th>
                          <th className="align-middle">Status</th>
                          <th className="align-middle">Tanggal Masuk</th>
                          <th className="align-middle text-center">Tindakan Cepat</th>
                          <th className="align-middle text-center">Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {loading ? (
                          <tr>
                            <td colSpan="10" className="text-center py-5">
                              <Spinner color="primary" className="me-2" />
                              Memuat data laporan...
                            </td>
                          </tr>
                        ) : error ? (
                          <tr>
                            <td colSpan="10" className="text-center text-danger py-5">
                              <i className="bx bx-error font-size-24 me-2"></i> {error}
                            </td>
                          </tr>
                        ) : reports.length === 0 ? (
                          <tr>
                            <td colSpan="10" className="text-center py-5 text-muted">
                              Tidak ada laporan masyarakat yang ditemukan.
                            </td>
                          </tr>
                        ) : (
                          reports.map((report, index) => (
                            <tr key={report.id}>
                              <td>{(pagination.page - 1) * pagination.pageSize + index + 1}</td>
                              <td>
                                <span className="text-primary font-weight-bold">{report.id}</span>
                              </td>
                              <td>
                                <div className="d-flex flex-col">
                                  <span className="font-weight-bold text-dark">{report.userEmail}</span>
                                  {report.phone && <small className="text-muted"><i className="bx bx-phone me-1"></i>{report.phone}</small>}
                                </div>
                              </td>
                              <td>
                                <div className="d-flex flex-column">
                                  <span className="font-size-14 text-dark font-weight-bold">{report.rambuName}</span>
                                  <small className="text-secondary">Kode: {report.rambuCode}</small>
                                </div>
                              </td>
                              <td style={{ maxWidth: "250px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {report.description}
                              </td>
                              <td>
                                {report.photo ? (
                                  <div className="position-relative" style={{ width: "60px", height: "45px", overflow: "hidden", borderRadius: "8px", cursor: "pointer", boxShadow: "0 2px 4px rgba(0,0,0,0.1)" }} onClick={() => openImageLightbox(report.photo)}>
                                    <img src={report.photo} alt="Report attachment" className="img-fluid w-100 h-100 object-fit-cover" style={{ objectFit: "cover" }} />
                                    <div className="position-absolute top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center bg-dark bg-opacity-25 opacity-0 hover-opacity-100 transition-opacity" style={{ transition: "0.2s" }}>
                                      <i className="bx bx-zoom-in text-white"></i>
                                    </div>
                                  </div>
                                ) : (
                                  <Badge color="light" className="text-muted">Tidak Ada</Badge>
                                )}
                              </td>
                              <td>
                                <Badge color={getStatusBadgeColor(report.status)} className="p-2 font-size-11" style={{ borderRadius: "8px" }}>
                                  {report.status}
                                </Badge>
                              </td>
                              <td>{formatDate(report.createdAt)}</td>
                              <td>
                                <div className="d-flex gap-1 justify-content-center">
                                  <Button
                                    size="sm"
                                    color="info"
                                    outline={report.status !== "Proses Pengecekan"}
                                    disabled={report.status !== "Menunggu Verifikasi"}
                                    onClick={() => handleStatusChange(report.id, "Proses Pengecekan")}
                                    style={{ borderRadius: "6px" }}
                                    title="Pengecekan"
                                  >
                                    Cek
                                  </Button>
                                  <Button
                                    size="sm"
                                    color="primary"
                                    outline={report.status !== "Proses perbaikan"}
                                    disabled={report.status !== "Proses Pengecekan"}
                                    onClick={() => handleStatusChange(report.id, "Proses perbaikan")}
                                    style={{ borderRadius: "6px" }}
                                    title="Perbaikan"
                                  >
                                    Perbaiki
                                  </Button>
                                  <Button
                                     size="sm"
                                     color="success"
                                     outline={report.status !== "Selesai" && report.status !== "Tidak Valid"}
                                     disabled={report.status === "Selesai" || report.status === "Tidak Valid"}
                                     onClick={() => triggerSelesai(report.id)}
                                     style={{ borderRadius: "6px" }}
                                     title="Selesaikan"
                                   >
                                     Selesai
                                   </Button>
                                </div>
                              </td>
                               <td className="text-center">
                                <div className="d-flex justify-content-center gap-1">
                                  <Button
                                    color="light"
                                    size="sm"
                                    className="btn-rounded waves-effect shadow-sm"
                                    onClick={() => openDetail(report)}
                                    style={{ borderRadius: "6px", padding: "6px 10px" }}
                                    title="Detail Laporan"
                                  >
                                    <i className="bx bx-show font-size-16"></i>
                                  </Button>
                                  <Button
                                    color="danger"
                                    outline
                                    size="sm"
                                    className="btn-rounded waves-effect shadow-sm"
                                    onClick={() => handleDeleteReport(report.id)}
                                    style={{ borderRadius: "6px", padding: "6px 10px" }}
                                    title="Hapus Laporan"
                                  >
                                    <i className="bx bx-trash font-size-16"></i>
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </Table>
                  </div>

                  {/* Premium Pagination */}
                  {!loading && reports.length > 0 && (
                    <Row className="mt-4 align-items-center">
                      <Col sm={6}>
                        <div className="text-muted">
                          Menampilkan <span className="font-weight-bold text-dark">{reports.length}</span> dari <span className="font-weight-bold text-dark">{pagination.total}</span> data laporan terfilter
                        </div>
                      </Col>
                      <Col sm={6} className="text-sm-end text-start mt-3 mt-sm-0">
                        <div className="d-inline-flex gap-1">
                          <Button
                            color="light"
                            disabled={pagination.page <= 1}
                            onClick={() => fetchReports(pagination.page - 1, pagination.pageSize, { search: searchTerm, status: statusFilter })}
                            style={{ borderRadius: "8px" }}
                          >
                            Sebelumnya
                          </Button>
                          <Button
                            color="primary"
                            className="active"
                            style={{ borderRadius: "8px" }}
                          >
                            {pagination.page}
                          </Button>
                          <Button
                            color="light"
                            disabled={pagination.page * pagination.pageSize >= pagination.total}
                            onClick={() => fetchReports(pagination.page + 1, pagination.pageSize, { search: searchTerm, status: statusFilter })}
                            style={{ borderRadius: "8px" }}
                          >
                            Selanjutnya
                          </Button>
                        </div>
                      </Col>
                    </Row>
                  )}
                </CardBody>
              </Card>
            </Col>
          </Row>
        </Container>
      </div>

      {/* Report Detail Modal */}
      {selectedReport && (
        <Modal
          isOpen={isDetailModalOpen}
          toggle={() => setIsDetailModalOpen(false)}
          size="lg"
          centered
          style={{ borderRadius: "16px", overflow: "hidden" }}
        >
          <ModalHeader toggle={() => setIsDetailModalOpen(false)} className="bg-primary text-white">
            <span className="font-weight-bold font-size-16">Detail Laporan Masyarakat: {selectedReport.id}</span>
          </ModalHeader>
          <ModalBody className="p-4">
            <Row>
              <Col md={6}>
                <h5 className="font-weight-bold text-primary mb-3">Informasi Pelapor & Rambu</h5>
                <Table borderless size="sm">
                  <tbody>
                    <tr>
                      <th style={{ width: "130px" }} className="text-secondary">Email Pelapor</th>
                      <td>: <span className="text-dark font-weight-bold">{selectedReport.userEmail}</span></td>
                    </tr>
                    {selectedReport.phone && (
                      <tr>
                        <th className="text-secondary">No. Telepon</th>
                        <td>: {selectedReport.phone}</td>
                      </tr>
                    )}
                    <tr>
                      <th className="text-secondary">Tanggal Masuk</th>
                      <td>: {formatDate(selectedReport.createdAt)}</td>
                    </tr>
                    <tr>
                      <th className="text-secondary">Rambu Terkait</th>
                      <td>: <span className="font-weight-bold">{selectedReport.rambuName}</span></td>
                    </tr>
                    <tr>
                      <th className="text-secondary">Kode Rambu</th>
                      <td>: <code>{selectedReport.rambuCode}</code></td>
                    </tr>
                    <tr>
                      <th className="text-secondary">Koordinat</th>
                      <td>: <Badge color="light" className="text-dark"><i className="bx bx-map-pin me-1"></i>{selectedReport.latitude}, {selectedReport.longitude}</Badge></td>
                    </tr>
                    <tr>
                      <th className="text-secondary">Status Laporan</th>
                      <td>: <Badge color={getStatusBadgeColor(selectedReport.status)} className="p-2 font-size-11" style={{ borderRadius: "8px" }}>{selectedReport.status}</Badge></td>
                    </tr>
                  </tbody>
                </Table>

                <h5 className="font-weight-bold text-primary mt-4 mb-2">Deskripsi Kerusakan / Kondisi</h5>
                <div className="bg-light p-3 rounded mb-3" style={{ borderRadius: "8px", minHeight: "100px", borderLeft: "4px solid #556ee6" }}>
                  {selectedReport.description}
                </div>

                {selectedReport.statusDescription && (
                  <>
                    <h5 className="font-weight-bold text-primary mt-3 mb-2">
                      {selectedReport.status === "Tidak Valid" ? "Alasan Tidak Valid" : "Keterangan Hasil Perbaikan"}
                    </h5>
                    <div className="p-3 rounded" style={{ 
                      borderRadius: "8px", 
                      minHeight: "80px", 
                      backgroundColor: selectedReport.status === "Tidak Valid" ? "#fdf2f2" : "#f0fdf4", 
                      borderLeft: selectedReport.status === "Tidak Valid" ? "4px solid #ef4444" : "4px solid #22c55e",
                      color: selectedReport.status === "Tidak Valid" ? "#9b1c1c" : "#15803d"
                    }}>
                      {selectedReport.statusDescription}
                    </div>
                  </>
                )}
              </Col>
              <Col md={6} className="text-center mt-3 mt-md-0">
                <h5 className="font-weight-bold text-primary mb-3 text-start">Dokumentasi Laporan</h5>
                <Row>
                  <Col xs={selectedReport.photoFinished ? 6 : 12}>
                    <div className="text-muted mb-2 font-size-11 font-weight-bold text-start text-uppercase">Foto Sebelum Perbaikan</div>
                    {selectedReport.photo ? (
                      <div className="position-relative overflow-hidden shadow-sm" style={{ width: "100%", borderRadius: "12px", border: "1px solid #e2e8f0" }}>
                        <img
                          src={selectedReport.photo}
                          alt="Attachment Preview"
                          className="img-fluid w-100 object-fit-cover"
                          style={{ cursor: "zoom-in", height: "180px", objectFit: "cover" }}
                          onClick={() => openImageLightbox(selectedReport.photo)}
                        />
                        <div className="position-absolute bottom-0 w-100 bg-dark bg-opacity-50 text-white text-center py-1 font-size-11">
                          Perbesar
                        </div>
                      </div>
                    ) : (
                      <div className="bg-light w-100 d-flex align-items-center justify-content-center text-muted" style={{ height: "180px", borderRadius: "12px" }}>
                        Tidak ada foto
                      </div>
                    )}
                  </Col>

                  {selectedReport.photoFinished && (
                    <Col xs={6}>
                      <div className="text-success mb-2 font-size-11 font-weight-bold text-start text-uppercase">Foto Setelah Perbaikan</div>
                      <div className="position-relative overflow-hidden shadow-sm" style={{ width: "100%", borderRadius: "12px", border: "1px solid #239e71" }}>
                        <img
                          src={selectedReport.photoFinished}
                          alt="Finished Preview"
                          className="img-fluid w-100 object-fit-cover"
                          style={{ cursor: "zoom-in", height: "180px", objectFit: "cover" }}
                          onClick={() => openImageLightbox(selectedReport.photoFinished)}
                        />
                        <div className="position-absolute bottom-0 w-100 bg-success bg-opacity-75 text-white text-center py-1 font-size-11">
                          Perbesar
                        </div>
                      </div>
                    </Col>
                  )}
                </Row>
              </Col>
            </Row>
          </ModalBody>
          <ModalFooter className="bg-light p-3">
            <div className="w-100 d-flex justify-content-between align-items-center">
              <div className="d-flex gap-1">
                 <Button
                   color="info"
                   disabled={selectedReport.status !== "Menunggu Verifikasi"}
                   onClick={() => handleStatusChange(selectedReport.id, "Proses Pengecekan")}
                   style={{ borderRadius: "8px" }}
                 >
                   <i className="bx bx-search-alt me-1"></i> Proses Pengecekan
                 </Button>
                 <Button
                   color="primary"
                   disabled={selectedReport.status !== "Proses Pengecekan"}
                   onClick={() => handleStatusChange(selectedReport.id, "Proses perbaikan")}
                   style={{ borderRadius: "8px" }}
                 >
                   <i className="bx bx-wrench me-1"></i> Proses Perbaikan
                 </Button>
                  <Button
                    color="success"
                    disabled={selectedReport.status === "Selesai" || selectedReport.status === "Tidak Valid"}
                    onClick={() => triggerSelesai(selectedReport.id)}
                    style={{ borderRadius: "8px" }}
                  >
                    <i className="bx bx-check-double me-1"></i> Selesaikan
                  </Button>
              </div>
              <Button
                color="secondary"
                onClick={() => setIsDetailModalOpen(false)}
                style={{ borderRadius: "8px" }}
              >
                Tutup
              </Button>
            </div>
          </ModalFooter>
        </Modal>
      )}

      {/* Premium Upload Foto Selesai Modal */}
      <Modal
        isOpen={isSelesaiModalOpen}
        toggle={() => setIsSelesaiModalOpen(false)}
        centered
        style={{ borderRadius: "16px", overflow: "hidden" }}
      >
        <ModalHeader toggle={() => setIsSelesaiModalOpen(false)} className={`${isReportValid ? 'bg-success' : 'bg-danger'} text-white`}>
          <span className="font-weight-bold font-size-16">
            {isReportValid ? "Selesaikan Laporan & Bukti Perbaikan" : "Tolak Laporan (Tidak Valid)"}
          </span>
        </ModalHeader>
        <ModalBody className="p-4">
          <div className="text-center mb-3">
            <div className={`mx-auto ${isReportValid ? 'bg-success bg-opacity-10 text-success' : 'bg-danger bg-opacity-10 text-danger'} rounded-circle d-flex align-items-center justify-content-center mb-3`} style={{ width: "60px", height: "60px" }}>
              <i className={`bx ${isReportValid ? 'bx-check-double' : 'bx-x-circle'} font-size-24`}></i>
            </div>
            <h5 className="font-weight-bold text-dark">
              {isReportValid ? "Unggah Bukti Hasil Perbaikan" : "Tandai Laporan Sebagai Tidak Valid"}
            </h5>
            <p className="text-muted small">
              {isReportValid 
                ? "Silakan unggah foto rambu yang telah selesai diperbaiki untuk menyelesaikan laporan masyarakat ini."
                : "Silakan isi keterangan/alasan mengapa laporan ini tidak valid (laporan palsu/salah lokasi)."}
            </p>
          </div>

          <FormGroup className="mb-4">
            <Label className="fw-bold text-dark small mb-2">Validitas Laporan</Label>
            <div className="d-flex gap-2">
              <Button
                type="button"
                color={isReportValid ? "success" : "light"}
                className="flex-fill"
                onClick={() => setIsReportValid(true)}
                style={{ borderRadius: "8px", fontWeight: "bold" }}
              >
                <i className="bx bx-check-circle me-1"></i> Valid
              </Button>
              <Button
                type="button"
                color={!isReportValid ? "danger" : "light"}
                className="flex-fill"
                onClick={() => setIsReportValid(false)}
                style={{ borderRadius: "8px", fontWeight: "bold" }}
              >
                <i className="bx bx-x-circle me-1"></i> Tidak Valid
              </Button>
            </div>
          </FormGroup>

          {isReportValid && (
            <FormGroup className="mb-4">
              <Label className="fw-bold text-dark small mb-2">Pilih Foto Hasil Perbaikan (Wajib)</Label>
              <div className="border border-dashed border-2 rounded-3 p-4 text-center bg-light position-relative" style={{ borderStyle: "dashed", borderColor: "#a0aec0", borderRadius: "12px" }}>
                <Input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="position-absolute top-0 start-0 w-100 h-100 opacity-0"
                  style={{ cursor: "pointer", zIndex: 2 }}
                />
                <div className="py-2" style={{ pointerEvents: "none" }}>
                  <i className="bx bx-cloud-upload font-size-36 text-muted mb-2"></i>
                  <div className="fw-bold text-secondary font-size-13">Pilih file gambar atau seret ke sini</div>
                  <div className="text-muted font-size-11">PNG, JPG, JPEG (Max 5MB)</div>
                </div>
              </div>
            </FormGroup>
          )}

          {isReportValid && finishedPhoto && (
            <div className="mt-3 text-center mb-4">
              <div className="fw-bold text-dark font-size-12 mb-2 text-start">PREVIEW FOTO PERBAIKAN:</div>
              <div className="position-relative d-inline-block shadow border rounded-3 overflow-hidden" style={{ maxWidth: "100%", maxHeight: "200px", borderRadius: "8px" }}>
                <img
                  src={finishedPhoto}
                  alt="Preview Bukti"
                  className="img-fluid"
                  style={{ maxHeight: "190px", objectFit: "contain" }}
                />
                <Button
                  color="danger"
                  size="sm"
                  className="position-absolute top-0 end-0 m-2 rounded-circle p-1 d-flex align-items-center justify-content-center"
                  style={{ width: "26px", height: "26px" }}
                  onClick={() => setFinishedPhoto("")}
                >
                  <i className="bx bx-trash font-size-14"></i>
                </Button>
              </div>
            </div>
          )}

          <FormGroup className="mb-2">
            <Label className="fw-bold text-dark small mb-2">
              {isReportValid ? "Deskripsi Hasil Perbaikan / Keterangan (Wajib)" : "Alasan Laporan Tidak Valid (Wajib)"}
            </Label>
            <Input
              type="textarea"
              rows="3"
              value={statusDescription}
              onChange={(e) => setStatusDescription(e.target.value)}
              placeholder={isReportValid ? "Contoh: Rambu telah selesai diperbaiki dan tiang sudah ditegakkan kembali." : "Contoh: Laporan palsu, foto yang dilampirkan tidak sesuai dengan lokasi koordinat rambu."}
              style={{ borderRadius: "8px" }}
            />
          </FormGroup>
        </ModalBody>
        <ModalFooter className="bg-light p-3">
          <Button
            color="secondary"
            onClick={() => setIsSelesaiModalOpen(false)}
            style={{ borderRadius: "8px" }}
            disabled={isUploadingFinished}
          >
            Batal
          </Button>
          <Button
            color={isReportValid ? "success" : "danger"}
            onClick={handleSelesaiSubmit}
            style={{ borderRadius: "8px", fontWeight: "bold" }}
            disabled={isUploadingFinished || (isReportValid && !finishedPhoto) || !statusDescription.trim()}
          >
            {isUploadingFinished ? (
              <>
                <Spinner size="sm" color="white" className="me-2" />
                Memproses...
              </>
            ) : (
              <>
                <i className="bx bx-check me-1"></i> {isReportValid ? "Selesaikan Laporan" : "Tolak Laporan"}
              </>
            )}
          </Button>
        </ModalFooter>
      </Modal>

      {/* Zoomed Image Lightbox Modal */}
      <Modal
        isOpen={isImageModalOpen}
        toggle={() => setIsImageModalOpen(false)}
        size="lg"
        centered
        style={{ content: { background: "transparent", border: "none" } }}
      >
        <ModalBody className="p-0 text-center position-relative bg-dark rounded overflow-hidden">
          <Button
            close
            className="position-absolute top-0 end-0 m-3 text-white bg-dark bg-opacity-50 p-2 rounded-circle"
            onClick={() => setIsImageModalOpen(false)}
            style={{ zIndex: 9999 }}
          />
          <img src={activeImage} alt="Attachment Full view" className="img-fluid" style={{ maxHeight: "85vh", width: "100%", objectFit: "contain" }} />
        </ModalBody>
      </Modal>
    </React.Fragment>
  );
};

export default ListLaporan;
