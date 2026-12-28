import { ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import { currentRole, isReceptionist } from "./lib";

const DESK_PAGES = ["/gate-access", "/profile", "/not-accessible"];

/** Receptionists only work with visitors, so every other panel page leads back to Gate Access. */
const DeskLimit = ({ children }: { children: ReactNode }) => {
  const { pathname } = useLocation();
  return isReceptionist(currentRole()) && !DESK_PAGES.includes(pathname.replace(/\/+$/, "")) ? (
    <Navigate to="/gate-access" replace />
  ) : (
    <>{children}</>
  );
};
export default DeskLimit;
