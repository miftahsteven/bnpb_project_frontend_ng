import React, { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";

const Authmiddleware = (props) => {
  const [isAuthenticated, setIsAuthenticated] = useState(null);
  const location = useLocation();

  useEffect(() => {
    let isMounted = true;
    const checkAuth = async () => {
      const authStr = localStorage.getItem("auth");
      if (!authStr) {
        if (isMounted) setIsAuthenticated(false);
        return;
      }
      
      try {
        const authData = JSON.parse(authStr);
        if (!authData || !authData.token) {
          if (isMounted) setIsAuthenticated(false);
          return;
        }

        const res = await fetch(`${import.meta.env.VITE_APP_DATABASEURL}/users/me`, {
          headers: {
            Authorization: `Bearer ${authData.token}`
          }
        });

        if (res.ok) {
          const userData = await res.json();
          // Perbarui informasi di localStorage berdasarkan data valid dari server
          localStorage.setItem("auth", JSON.stringify({
            token: authData.token,
            user_id: userData.id,
            name: userData.name,
            username: userData.username,
            role: userData.role,
            satker_id: userData.satker_id,
            satker_name: userData.satuanKerja?.name || null,
            prov_id: userData.satuanKerja?.prov_id || null,
            city_id: userData.satuanKerja?.citiy_id || null
          }));
          if (isMounted) setIsAuthenticated(true);
        } else {
          localStorage.removeItem("auth");
          if (isMounted) setIsAuthenticated(false);
        }
      } catch (err) {
        localStorage.removeItem("auth");
        if (isMounted) setIsAuthenticated(false);
      }
    };

    checkAuth();
    return () => { isMounted = false; };
  }, [location.pathname]);

  if (isAuthenticated === null) {
    // Tampilkan layar kosong / loading kecil sambil menunggu validasi backend
    return <div>Verifying session...</div>;
  }

  if (isAuthenticated === false) {
    return (
      <Navigate to="/login" state={{ from: location }} replace />
    );
  }

  return <React.Fragment>{props.children}</React.Fragment>;
};

export default Authmiddleware;
