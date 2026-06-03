import { useState, useCallback } from 'react';
import api from '../api/axios';

export const useLaporan = () => {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: 10,
    total: 0
  });

  const fetchReports = useCallback(async (page = 1, pageSize = 10, filters = {}) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.append('page', page);
      params.append('pageSize', pageSize);
      if (filters.search) params.append('search', filters.search);
      if (filters.status) params.append('status', filters.status);

      const response = await api.get(`/public-reports?${params.toString()}`);
      setData(response.data.data || []);
      setPagination({
        page: Number(response.data.page),
        pageSize: Number(response.data.pageSize),
        total: Number(response.data.total)
      });
    } catch (err) {
      console.error("Failed to fetch reports:", err);
      setError(err?.response?.data?.message || err.message || 'Gagal memuat laporan');
    } finally {
      setLoading(false);
    }
  }, []);

  const updateReportStatus = async (id, status, photoFinished = null, statusDescription = null, filters = {}) => {
    setLoading(true);
    try {
      const payload = { status };
      if (photoFinished) {
        payload.photoFinished = photoFinished;
      }
      if (statusDescription) {
        payload.statusDescription = statusDescription;
      }
      await api.put(`/public-reports/${id}/status`, payload);
      await fetchReports(pagination.page, pagination.pageSize, filters);
    } catch (err) {
      const msg = err?.response?.data?.message || err.message || 'Gagal memperbarui status';
      setError(msg);
      throw new Error(msg);
    } finally {
      setLoading(false);
    }
  };

  const deleteReport = async (id, filters = {}) => {
    setLoading(true);
    try {
      await api.delete(`/public-reports/${id}`);
      await fetchReports(pagination.page, pagination.pageSize, filters);
    } catch (err) {
      const msg = err?.response?.data?.message || err.message || 'Gagal menghapus laporan';
      setError(msg);
      throw new Error(msg);
    } finally {
      setLoading(false);
    }
  };

  return {
    data,
    loading,
    error,
    pagination,
    setPagination,
    fetchReports,
    updateReportStatus,
    deleteReport
  };
};

export default useLaporan;
