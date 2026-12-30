"use client";



import { useState } from "react";

import { Mail, Lock, Eye, EyeOff, ArrowRight } from "lucide-react";

import Link from "next/link";

import { AuthScene } from "../AuthScene";
import { GoogleSignIn } from "../GoogleSignIn";



export default function LoginPage() {

  const [username, setUsername] = useState("");

  const [password, setPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);

  const [error, setError] = useState("");



  const handleSubmit = async (e: React.FormEvent) => {

    e.preventDefault();

    setLoading(true);

    setError("");



    try {

      const response = await fetch("/api/tracker/auth/login/", {

        method: "POST",

        headers: { "Content-Type": "application/json" },

        body: JSON.stringify({ username, password }),

      });



      if (response.ok) {

        const data = await response.json();

        console.log("Login successful, data:", data);

        console.log("User data from backend:", data.user);

        localStorage.setItem("token", data.token);

        localStorage.setItem("user", JSON.stringify(data.user));

        console.log("User data stored in localStorage");

        console.log("Verify storage:", localStorage.getItem("token"), localStorage.getItem("user"));

        window.location.href = "/admin/dashboard";

      } else {

        const errorData = await response.json();

        console.error("Login error response:", errorData);

        setError(errorData.error || "Invalid credentials");

      }

    } catch (err) {

      console.error("Login error:", err);

      setError("Login failed. Please try again.");

    } finally {

      setLoading(false);

    }

  };



  return <AuthScene>

    <header className="astral-auth-heading">

      <h1>Welcome Back!</h1>

      <p>Sign in to access your dashboard</p>

      <i aria-hidden="true"/>

    </header>

    {error && <p className="astral-auth-error" role="alert">{error}</p>}

    <form className="astral-auth-form" onSubmit={handleSubmit}>

      <label className="astral-auth-field">

        <Mail size={21} aria-hidden="true"/>

        <span className="sr-only">Email or username</span>

        <input autoComplete="username" placeholder="Email Address" value={username}

          onChange={e => setUsername(e.target.value)} required/>

      </label>

      <label className="astral-auth-field">

        <Lock size={21} aria-hidden="true"/>

        <span className="sr-only">Password</span>

        <input type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Password"

          value={password} onChange={e => setPassword(e.target.value)} required/>

        <button type="button" aria-label={showPassword ? "Hide password" : "Show password"}

          onClick={e => { e.preventDefault(); setShowPassword(value => !value); }}>

          {showPassword ? <EyeOff size={20}/> : <Eye size={20}/>}

        </button>

      </label>

      <div className="astral-auth-options">

        <span>Staff access</span>

        <Link href="/auth/forgot-password">Forgot Password?</Link>

      </div>

      <button className="astral-auth-submit" type="submit" disabled={loading}>

        {loading ? "Signing in…" : "Login"} <ArrowRight size={21} aria-hidden="true"/>

      </button>

    </form>

    <GoogleSignIn/>
    <p className="astral-auth-switch">Don’t have an account? <Link href="/auth/signup">Sign Up</Link></p>

  </AuthScene>;

}

