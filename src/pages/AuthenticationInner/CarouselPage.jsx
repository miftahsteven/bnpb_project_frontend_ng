import React from "react";
import { Carousel } from "react-responsive-carousel";
import "react-responsive-carousel/lib/styles/carousel.min.css";
import { Col } from "reactstrap";

// img 
import authOverlay from "../../assets/images/bg-login.png";

import PublicMapMenu from "./PublicMapMenu";

const CarouselPage = () => {
  return (
    <React.Fragment>
      <Col xl={9}>
        <div className="auth-full-bg pt-lg-5 p-4 position-relative">
          <div className="w-100">
            <div
              className="bg-overlay"
              style={{
                //backgroundImage: `url(${authOverlay})`,
                //backgroundRepeat: "no-repeat",
                //backgroundPosition: "center",
                //backgroundSize: "contain", // jaga gambar proporsional dan tidak memenuhi layar
                backgroundColor: "rgba(0,0,0,0.25)", // beri kontras ringan di pinggir
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: '100%'
              }}
            >
              {/* Public Map Menu Floating */}
              <PublicMapMenu />
              
              <iframe
                  src="/map-login"
                  title="Full Map View"
                  style={{ width: '100%', height: '100%', border: 0 }}
                  allowFullScreen
                ></iframe>
            </div>
            <div className="d-flex h-100 flex-column">
              <div className="p-4 mt-auto">
                <div className="row justify-content-center">
                  <div className="col-lg-7">
                    <div className="text-center">
                      {/* <h4 className="mb-3">
                        <i className="bx bxs-quote-alt-left text-primary h1 align-middle me-3"></i>
                        <span className="text-primary">5k</span>+ Satisfied
                        clients
                      </h4> */}
                      <div dir="ltr">
                        {/* <Carousel className="owl-carousel owl-theme auth-review-carousel slider_css" id="auth-review-carousel"
                          showThumbs={false}> */}                                                
                        {/* </Carousel> */}
                        {/* berikan informasi nama sistem disini berwarna putih "Sistem Informasi Manajemen Rambu Bencana BNPB" */}
                        
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Col>
    </React.Fragment >
  )
}
export default CarouselPage
