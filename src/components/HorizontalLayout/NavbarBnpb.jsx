import PropTypes from "prop-types";
import React, { useState, useEffect } from "react";
import { Row, Col, Collapse } from "reactstrap";
import { Link } from "react-router-dom";
import withRouter from "../Common/withRouter";
import classname from "classnames";

//i18n
import { withTranslation } from "react-i18next";

import { connect } from "react-redux";

const Navbar = (props) => {
  const [dashboard, setdashboard] = useState(false);
  const [ui, setui] = useState(false);
  const [app, setapp] = useState(false);
  const [email, setemail] = useState(false);
  const [ecommerce, setecommerce] = useState(false);
  const [crypto, setcrypto] = useState(false);
  const [project, setproject] = useState(false);
  const [task, settask] = useState(false);
  const [contact, setcontact] = useState(false);
  const [blog, setBlog] = useState(false);
  const [job, setJob] = useState(false);
  const [candidate, setCandidate] = useState(false);
  const [component, setcomponent] = useState(false);
  const [form, setform] = useState(false);
  const [table, settable] = useState(false);
  const [chart, setchart] = useState(false);
  const [icon, seticon] = useState(false);
  const [map, setmap] = useState(false);
  const [extra, setextra] = useState(false);
  const [invoice, setinvoice] = useState(false);
  const [auth, setauth] = useState(false);
  const [utility, setutility] = useState(false);
  const [role, setrole] = useState(false);

  useEffect(() => {
    var matchingMenuItem = null;
    var ul = document.getElementById("navigation");
    var items = ul.getElementsByTagName("a");
    removeActivation(items);
    for (var i = 0; i < items.length; ++i) {
      if (window.location.pathname === items[i].pathname) {
        matchingMenuItem = items[i];
        break;
      }
    }
    if (matchingMenuItem) {
      activateParentDropdown(matchingMenuItem);
    }
  });

  useEffect(() => {
    const fetchRole = async () => {
      const authData = localStorage.getItem("auth");
      if (authData) {
        setauth(true);
        const parsedAuth = JSON.parse(authData);
        if (parsedAuth && parsedAuth.token) {
          try {
            const BASE_URL = import.meta.env.VITE_APP_DATABASEURL;
            const response = await fetch(`${BASE_URL}/users/getRole`, {
              method: "GET",
              headers: {
                Authorization: `Bearer ${parsedAuth.token}`,
                "Content-Type": "application/json",
              },
            });
            if (response.ok) {
              const result = await response.json();
              if (result && typeof result.role !== "undefined") {
                setrole(result.role);
              } else {
                setrole(false);
              }
            } else {
              setrole(false);
            }
          } catch (error) {
            console.error("Error fetching role:", error);
            setrole(false);
          }
        } else {
          setrole(false);
        }
      } else {
        setauth(false);
        setrole(false);
      }
    };
    fetchRole();
  }, []);

  const removeActivation = (items) => {
    for (var i = 0; i < items.length; ++i) {
      var item = items[i];
      const parent = items[i].parentElement;
      if (item && item.classList.contains("active")) {
        item.classList.remove("active");
      }
      if (parent) {
        if (parent.classList.contains("active")) {
          parent.classList.remove("active");
        }
      }
    }
  };

  function activateParentDropdown(item) {
    item.classList.add("active");
    const parent = item.parentElement;
    if (parent) {
      parent.classList.add("active"); // li
      const parent2 = parent.parentElement;
      parent2.classList.add("active"); // li
      const parent3 = parent2.parentElement;
      if (parent3) {
        parent3.classList.add("active"); // li
        const parent4 = parent3.parentElement;
        if (parent4) {
          parent4.classList.add("active"); // li
          const parent5 = parent4.parentElement;
          if (parent5) {
            parent5.classList.add("active"); // li
            const parent6 = parent5.parentElement;
            if (parent6) {
              parent6.classList.add("active"); // li
            }
          }
        }
      }
    }
    return false;
  }

  return (
    <React.Fragment>
      <div className="topnav">
        <div className="container-fluid">
          <nav
            className="navbar navbar-light navbar-expand-lg topnav-menu"
            id="navigation"
          >
            <Collapse
              isOpen={props.leftMenu}
              className="navbar-collapse"
              id="topnav-menu-content"
            >
              <ul className="navbar-nav">
                <li className="nav-item dropdown">
                  <Link
                    className="nav-link  arrow-none"
                    onClick={(e) => {
                      e.preventDefault();
                      setdashboard(!dashboard);
                    }}
                    to="/#"
                  >
                    <i className="bx bx-home-circle me-2"></i>
                    {props.t("Dashboard")} {props.menuOpen}
                    <div className="arrow-down"></div>
                  </Link>
                  <div
                    className={classname("dropdown-menu", { show: dashboard })}
                  >
                    <Link to="/dashboard-fullmap" className="dropdown-item">
                      {props.t("Full Map")}
                    </Link>
                    <Link to="/dashboard" className="dropdown-item">
                      {props.t("Reporting")}
                    </Link>
                  </div>
                </li>

                <li className="nav-item dropdown">
                  <Link
                    to="/#"
                    onClick={(e) => {
                      e.preventDefault();
                      setapp(!app);
                    }}
                    className="nav-link z arrow-none"
                  >
                    <i className="bx bx-customize me-2"></i>
                    {props.t("Data Rambu")} <div className="arrow-down"></div>
                  </Link>
                  <div className={classname("dropdown-menu", { show: app })}>
                    <Link to="/list-rambu" className="dropdown-item">
                      {props.t("List Rambu")}
                    </Link>
                    <Link to="/list-archived" className="dropdown-item">
                      {props.t("List Archived")}
                    </Link>
                    <Link to="/simulasi" className="dropdown-item">
                      {props.t("Simulasi")}
                    </Link>
                  </div>
                </li>

                <li className="nav-item">
                  <Link
                    to="/list-laporan"
                    className="nav-link arrow-none"
                  >
                    <i className="bx bx-chat me-2"></i>
                    {props.t("Laporan Masyarakat")}
                  </Link>
                </li>
                { role == 1 && (
                <li className="nav-item dropdown">
                  <Link
                    className="nav-link  arrow-none"
                    to="/#"
                    onClick={(e) => {
                      e.preventDefault();
                      setextra(!extra);
                    }}
                  >
                    <i className="bx bx-file me-2"></i>
                    {props.t("User Management")} <div className="arrow-down"></div>
                  </Link>
                  <div className={classname("dropdown-menu", { show: extra })}>

                    <Link to="/list-user" className="dropdown-item">
                      {props.t("List User")}
                    </Link>                    
                  </div>
                </li>
                )}
                {//role == 1 && (
                // <li className="nav-item dropdown">
                //   <Link
                //     to="/#"
                //     className="nav-link  arrow-none"
                //     onClick={(e) => {
                //       e.preventDefault();
                //       setcomponent(!component);
                //     }}
                //   >
                //     <i className="bx bx-collection me-2"></i>
                //     {props.t("Data Referensi")} <div className="arrow-down"></div>
                //   </Link>
                //   <div
                //     className={classname("dropdown-menu", { show: component })}
                //   >
                //     <Link to="/kategori-rambu" className="dropdown-item">
                //       {props.t("List Kategori Rambu")}
                //     </Link>
                //     <Link to="/jenis-rambu" className="dropdown-item">
                //       {props.t("List Jenis Rambu")}
                //     </Link>
                //     <Link to="/satker" className="dropdown-item">
                //       {props.t("Satuan Kerja")}
                //     </Link>
                //   </div>
                // </li>
                //)
                }
                
              </ul>
            </Collapse>
          </nav>
        </div>
      </div>
    </React.Fragment>
  );
};

Navbar.propTypes = {
  leftMenu: PropTypes.any,
  location: PropTypes.any,
  menuOpen: PropTypes.any,
  t: PropTypes.any,
};

const mapStatetoProps = (state) => {
  const { leftMenu } = state.Layout;
  return { leftMenu };
};

export default withRouter(
  connect(mapStatetoProps, {})(withTranslation()(Navbar))
);
