"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import Image from "next/image";
import { useStaffWorkspace } from "@/components/staff/staff-workspace";

export default function StaffProfilePage() {
  const { selectedEventName } = useStaffWorkspace();
  const [fullName, setFullName] = useState("Dilini Rajapaksa");
  const [phone, setPhone] = useState("077 412 3388");
  const [photoUrl, setPhotoUrl] = useState("");
  const [notice, setNotice] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => () => {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
  }, [photoUrl]);

  function changePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setNotice("Choose an image file for your profile photo.");
      return;
    }
    setPhotoUrl(URL.createObjectURL(file));
    setNotice("");
  }

  function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (fullName.trim().length < 2 || phone.replace(/\D/g, "").length < 7) {
      setNotice("Enter your name and a valid phone number.");
      return;
    }
    setNotice("Profile changes saved for this demo session.");
  }

  function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!currentPassword || newPassword.length < 8 || newPassword !== confirmPassword) {
      setNotice("Enter the current password and a matching new password of at least 8 characters.");
      return;
    }
    setNotice("Password update simulated. No account password was changed.");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  }

  return (
    <div className="staff-profile-page">
      <header className="profile-header">
        <h1>Profile</h1>
        <p>Your staff account. Added by the Event Manager.</p>
      </header>

      {notice && <p className="profile-notice" role="status">{notice}</p>}

      <div className="profile-layout">
        <section className="profile-details-card">
          <h2>Details</h2>
          <div className="profile-photo-row">
            <div className="profile-photo">
              {photoUrl ? <Image src={photoUrl} alt="Staff profile" width={56} height={56} unoptimized /> : <span>DR</span>}
            </div>
            <label className="profile-photo-button">
              Change photo
              <input type="file" accept="image/*" onChange={changePhoto} aria-label="Change profile photo" />
            </label>
          </div>
          <form className="profile-details-form" onSubmit={saveProfile}>
            <label>Full name<input value={fullName} onChange={(event) => setFullName(event.target.value)} required /></label>
            <label>Role<input value="Staff" readOnly /></label>
            <label>Email<input value="dilini@eventhub.lk" readOnly /></label>
            <label>Phone<input value={phone} onChange={(event) => setPhone(event.target.value)} type="tel" required /></label>
            <button type="submit" className="profile-save-button">Save changes</button>
          </form>
        </section>

        <div className="profile-side-column">
          <section className="profile-password-card">
            <h2>Password</h2>
            <form onSubmit={updatePassword}>
              <label>Current password<input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required /></label>
              <label>New password<input type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} minLength={8} placeholder="At least 8 characters" required /></label>
              <label>Confirm new password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={8} required /></label>
              <button type="submit" className="profile-password-button">Update password</button>
            </form>
            <p className="profile-demo-note">Password changes are not connected to an account service in this demo.</p>
          </section>

          <section className="profile-month-card">
            <h2>This month</h2>
            <dl>
              <div><dt>Events worked</dt><dd>4</dd></div>
              <div><dt>Incidents raised</dt><dd>3</dd></div>
              <div><dt>Average handover time</dt><dd>18 min</dd></div>
            </dl>
            <p className="profile-event-note">Current assignment: {selectedEventName}</p>
          </section>
        </div>
      </div>
    </div>
  );
}
