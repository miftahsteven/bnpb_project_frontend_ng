import { useState } from 'react';
import api from '../api/axios';

const useExcel = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const importExcel = async (file) => {
    setLoading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const response = await api.post('/import-excel', formData, {
         headers: {
             'Content-Type': 'multipart/form-data'
         }
      });
      return response.data;
    } catch (err) {
      console.error("Upload error", err);
      const msg = err.response?.data?.message || err.message;
      setError(msg);
      throw new Error(msg);
    } finally {
      setLoading(false);
    }
  };

  const parseExcel = async (file) => {
    setLoading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const response = await api.post('/parse-excel', formData, {
         headers: {
             'Content-Type': 'multipart/form-data'
         }
      });
      return response.data;
    } catch (err) {
      console.error("Parse error", err);
      const msg = err.response?.data?.message || err.message;
      setError(msg);
      throw new Error(msg);
    } finally {
      setLoading(false);
    }
  };

  const uploadTempPhoto = async (file) => {
    setLoading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const response = await api.post('/import-excel-temp-photo', formData, {
         headers: {
             'Content-Type': 'multipart/form-data'
         }
      });
      return response.data; // returns { url, checksum, meta }
    } catch (err) {
      console.error("Temp photo upload error", err);
      const msg = err.response?.data?.message || err.message;
      setError(msg);
      throw new Error(msg);
    } finally {
      setLoading(false);
    }
  };

  const importExcelBulk = async (rows) => {
    setLoading(true);
    setError(null);

    try {
      const response = await api.post('/import-excel-bulk', { rows });
      return response.data;
    } catch (err) {
      console.error("Bulk save error", err);
      const msg = err.response?.data?.message || err.message;
      setError(msg);
      throw new Error(msg);
    } finally {
      setLoading(false);
    }
  };

  return { importExcel, parseExcel, uploadTempPhoto, importExcelBulk, loading, error };
};

export default useExcel;

