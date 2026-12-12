import React from "react";
import styles from "./StaffHeader.module.css";
import { getDisplayName } from "../../utils/currentUser";

export default function StaffHeader() {
  const staffName = getDisplayName();

  return (
    <div className={styles.header}>
      <h2 className={styles.text}>Welcome, {staffName}</h2>
    </div>
  );
}
