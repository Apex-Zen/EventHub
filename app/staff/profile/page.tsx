"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import Image from "next/image";
import { useStaffWorkspace } from "@/components/staff/staff-workspace";

export default function StaffProfilePage() {
  const {
    selectedEventName,
    profile,
    updateProfile,
    updatePassword: changePassword,
    assignments,
    tasks,
    incidents,
  } = useStaffWorkspace();
  const [fullName, setFullName] = useState(profile.full_name);
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [photoUrl, setPhotoUrl] = useState(profile.profile_image);
  const [photo, setPhoto] = useState<File | null>(null);
  const [notice, setNotice] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(
    () => () => {
      if (photoUrl) URL.revokeObjectURL(photoUrl);
    },
    [photoUrl],
  );

  function changePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setNotice("Choose an image file for your profile photo.");
      return;
    }
    setPhoto(file);
    setPhotoUrl(URL.createObjectURL(file));
    setNotice("");
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (fullName.trim().length < 2 || phone.replace(/\D/g, "").length < 7) {
      setNotice("Enter your name and a valid phone number.");
      return;
    }
    setNotice("");
    if (await updateProfile(fullName.trim(), phone, photo)) {
      setPhoto(null);
      setNotice("Profile updated.");
    }
  }

  async function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !currentPassword ||
      newPassword.length < 8 ||
      newPassword !== confirmPassword
    ) {
      setNotice(
        "Enter the current password and a matching new password of at least 8 characters.",
      );
      return;
    }
    setNotice("");
    if (!(await changePassword(currentPassword, newPassword))) return;
    setNotice("Password updated.");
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

      {notice && (
        <p className="profile-notice" role="status">
          {notice}
        </p>
      )}

      <div className="profile-layout">
        <section className="profile-details-card">
          <h2>Details</h2>
          <div className="profile-photo-row">
            <div className="profile-photo">
              {photoUrl ? (
                <Image
                  src={photoUrl}
                  alt="Staff profile"
                  width={56}
                  height={56}
                  unoptimized
                />
              ) : (
                <span>{fullName.slice(0, 1)}</span>
              )}
            </div>
            <label className="profile-photo-button">
              Change photo
              <input
                type="file"
                accept="image/jpeg,image/png"
                onChange={changePhoto}
                aria-label="Change profile photo"
              />
            </label>
          </div>
          <form className="profile-details-form" onSubmit={saveProfile}>
            <label>
              Full name
              <input
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                required
              />
            </label>
            <label>
              Role
              <input value={profile.job_title || "Staff"} readOnly />
            </label>
            <label>
              Email
              <input value={profile.email} readOnly />
            </label>
            <label>
              Phone
              <input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                type="tel"
                required
              />
            </label>
            <button type="submit" className="profile-save-button">
              Save changes
            </button>
          </form>
        </section>

        <div className="profile-side-column">
          <section className="profile-password-card">
            <h2>Password</h2>
            <form onSubmit={updatePassword}>
              <label>
                Current password
                <input
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  required
                />
              </label>
              <label>
                New password
                <input
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  minLength={8}
                  placeholder="At least 8 characters"
                  required
                />
              </label>
              <label>
                Confirm new password
                <input
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  minLength={8}
                  required
                />
              </label>
              <button type="submit" className="profile-password-button">
                Update password
              </button>
            </form>
            <p className="profile-demo-note">
              Use uppercase, lowercase and a number. Google-only accounts can
              set a password through Forgot password.
            </p>
          </section>

          <section className="profile-month-card">
            <h2>Assignments</h2>
            <dl>
              <div>
                <dt>Assigned events</dt>
                <dd>{assignments.length}</dd>
              </div>
              <div>
                <dt>Event incidents</dt>
                <dd>{incidents.length}</dd>
              </div>
              <div>
                <dt>Completed tasks</dt>
                <dd>{tasks.filter((t) => t.status === "Done").length}</dd>
              </div>
            </dl>
            <p className="profile-event-note">
              Current assignment: {selectedEventName}
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
