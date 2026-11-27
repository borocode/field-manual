# OpenMPTCProuter Cellular Bonding: Raspberry Pi 5 & Hyper-V Server

## 1. The Problem
Building a portable multi-carrier cellular bonding travel router (combining USB-tethered mobile devices and a hotspot Wi-Fi uplink) backed by a self-hosted **OpenMPTCProuter (OMR)** server on an existing Windows 11 24/7 host runs into three immediate failures if approached naively:

1. **WSL2 Lacks MPTCP Kernel Support:** Attempting to host the OMR server inside WSL2 fails because the default WSL2 kernel does not compile Multipath TCP (`CONFIG_MPTCP`) or allow replacing the kernel with OMR's custom `6.18-mptcp` build and `nftables` stack.
2. **Hyper-V Gen-2 Boot Refusal:** Moving the OMR server to a Hyper-V Generation 2 Debian VM fails to boot after OMR's kernel installation if UEFI Secure Boot remains enabled.
3. **Raspberry Pi 5 USB Power Brownouts:** Powering a Raspberry Pi 5 over a standard supply while tethering two mobile devices and a USB Wi-Fi dongle directly off its USB-A ports triggers undervoltage throttling, link drops, and spontaneous reboots.

## 2. Environment
* **Client Router Hardware:** Raspberry Pi 5 (8 GB RAM) running **OpenMPTCProuter `v0.64.1-6.18`** (OpenWrt-based client image).
* **WAN Uplinks on Client:**
  * `WAN1` (USB-C via powered hub): iPadOS device (`ipheth` + `usbmuxd`).
  * `WAN2` (USB-C via powered hub): Android 16 device (`rndis` / `ncm` USB tethering).
  * `WAN3` (USB Wi-Fi `radio1` STA): Mobile hotspot uplink (dynamic join/leave).
  * `LAN` (Built-in `radio0` AP): Dedicated 5 GHz Wi-Fi access point (separates AP and STA radios to avoid single-radio channel-lock drops).
* **Server Host:** Windows 11 (64-bit) with Hyper-V (`vmms`) enabled, running a Generation 2 Debian VM (`OMR-Server`) bridged via an External vSwitch.
* **DNS / Edge:** Cloudflare DNS (for Dynamic DNS hostname updates).

## 3. What Was Observed

### 1. WSL2 Kernel Configuration Check
Inspecting the running WSL2 kernel configuration confirmed that MPTCP is disabled at compile time:

```text
# CONFIG_MPTCP is not set
```

Because WSL2 shares a Microsoft-managed kernel across distributions and does not run a standard bootloader/initrd chain for arbitrary Debian kernel packages, OMR's server installer (`debian-x86_64.sh`) requires a full bootable Linux VM.

### 2. Hyper-V Generation 2 Secure Boot Trap
After installing OMR's `6.18` MPTCP kernel inside a Hyper-V Gen-2 Debian VM, rebooting fails at the UEFI firmware stage unless Secure Boot is disabled, because OMR's custom MPTCP kernel image is not signed against the Microsoft UEFI CA chain included in Hyper-V Gen-2 defaults.

### 3. Raspberry Pi 5 USB Current Ceiling
A Raspberry Pi 5 caps total downstream USB-A port current at **1.6 A across all four ports combined** (and only **600 mA** unless negotiated with a 5V/5A USB-C PD supply). Plugging two phones/tablets (which immediately draw charging current) plus a high-power USB Wi-Fi adapter directly into the Pi's ports exceeds the power budget, dropping USB enumeration (`ipheth`/`rndis`) or rebooting the board under load.

### 4. USB Wi-Fi Driver & Proxy Pitfalls
* **Out-of-Tree Realtek Drivers:** Generic Realtek USB Wi-Fi dongles relying on out-of-tree kernel modules frequently break across OMR kernel bumps, whereas **MediaTek MT7612U** (`kmod-mt76x2u`) and **MT7921AU** (`kmod-mt7921u`) work cleanly in mainline OpenWrt/OMR builds.
* **Cloudflare Orange-Cloud Proxying:** Enabling Cloudflare's HTTP proxy (`proxied: true`) on the DDNS A-record breaks OMR bonded tunnels (`TCP/UDP 65000–65535`) and SRT video ingest, because Cloudflare's standard proxy only handles HTTP/HTTPS traffic.
* **Double-Bonding & NAT Hairpinning:** Running a secondary bonding protocol (such as SRTLA) from a device already on the OMR Wi-Fi AP adds redundant encapsulation overhead on top of MPTCP/MQVPN/Glorytun; similarly, targeting the public DDNS hostname from behind the bonded LAN forces unnecessary NAT hairpinning.

## 4. What Helped

### 1. Dedicated Hyper-V Gen-2 VM With External vSwitch & Secure Boot Off
Use a bridged Hyper-V External vSwitch so the Debian VM receives a first-class LAN IP (via static DHCP reservation on the router) with zero `netsh portproxy` hacks, and explicitly disable Secure Boot before booting OMR's kernel:

```powershell
# Create bridged External vSwitch and Gen-2 VM (run elevated)
New-VMSwitch -Name "External-Bridge" -NetAdapterName "<PRIMARY_NIC_NAME>" -AllowManagementOS $true

New-VM -Name "OMR-Server" -MemoryStartupBytes 2GB -Generation 2 -SwitchName "External-Bridge" `
  -NewVHDPath "C:\VMs\OMR-Server\omr.vhdx" -NewVHDSizeBytes 20GB

Set-VMProcessor -VMName "OMR-Server" -Count 2
Set-VMFirmware -VMName "OMR-Server" -EnableSecureBoot Off
Set-VM -Name "OMR-Server" -AutomaticStartAction Start -AutomaticStopAction ShutDown
```

Forward `TCP+UDP 65000–65535` on the home edge router to the VM's static LAN IP, and configure Cloudflare DDNS (`omr.example.com`) with **`proxied: false` (DNS-only / grey cloud)** and **TTL `60`**.

### 2. Dual-Rail Power Architecture on the Pi 5
Separate the Pi's compute power rail from the tethered WAN devices using a dual-port 100 W+ 12 V USB-C PD adapter:

```text
[12V Dual-Port USB-C PD Adapter]
 ├── Port 1 (5V/5A 27W+ PD) ──► Raspberry Pi 5 USB-C Power In (dedicated compute rail)
 └── Port 2 (PD / 12V)      ──► Externally Powered USB 3.0 Hub ──► Pi 5 USB 3.0 Port
                                 ├── iPad (ipheth + usbmuxd)
                                 ├── Android (rndis/ncm, Default USB: USB Tethering)
                                 └── MediaTek MT7612U / MT7921AU USB Wi-Fi (radio1 STA)
```

### 3. Clean Radio Split & Direct-LAN Streaming Rule
* Bind the Pi's built-in `radio0` exclusively to the client 5 GHz AP (`CarBonded-5G`) and use the external USB adapter (`radio1`) for the secondary hotspot uplink (`WAN3`), so hotspot disconnects never stall the local client AP.
* Devices connected to `CarBonded-5G` already exit directly onto the home LAN via the OMR server VM; point local stream senders (e.g., plain SRT) straight at `<LOCAL_OBS_HOST_IP>:<PORT>` instead of routing back out through the public DDNS endpoint or layering SRTLA inside OMR.

### Rollback
* **Hyper-V VM:** Stop and remove the VM (`Stop-VM -Name "OMR-Server" -Force; Remove-VM -Name "OMR-Server"`) and delete the `External-Bridge` vSwitch if returning to single-host networking, then remove the `65000–65535` router port forward.
* **Cloudflare DDNS:** Delete the dedicated subdomain A-record without affecting root domain DNS.

## 5. Limits
* **Home Upload Ceiling:** Inbound bonded upload from the field (e.g., IRL video ingest) uses the home ISP's **download** headroom, which is typically large; however, traffic flowing **home-to-field** (downloads on the bonded Wi-Fi) competes directly with the home ISP's **upload** pipe.
* **Carrier CGNAT & UDP Shaping:** Some mobile carriers aggressively deprioritize or drop high-rate UDP flows; switching OMR's VPN/bonding transport between `MQVPN`, `Glorytun UDP`, and `Shadowsocks` may be required per carrier.
* **iOS Trust Pairing:** iPad/iPhone `usbmuxd` USB tethering requires tapping **Trust This Computer** once per Pi image flash before headless auto-tethering works on boot.

## Related Field Notes
* [Cross-Play Minecraft Architecture: Geyser, Bedrock UDP & Reverse Tunneling](minecraft-crossplay-geyser-tunneling.md) — UDP transport constraints, CGNAT traversal, and DNS routing tricks.
* [NVENC Hardware Encoding Architecture & Session Starvation](nvenc-hardware-encoding-architecture.md) — Downstream broadcast encoding stability once bonded streams land on the home rig.
* [Headless 24/7 Unattended Disk Unlock (LUKS2 + TPM 2.0)](headless-unattended-disk-unlock-tpm2.md) — Unattended recovery patterns for always-on infrastructure nodes.

## 6. Sources & Credit
* [OpenMPTCProuter Documentation](https://www.openmptcprouter.com/) and [`Ysurac/openmptcprouter`](https://github.com/Ysurac/openmptcprouter).
* [Raspberry Pi 5 Documentation — Power Supply & USB Current Limits](https://www.raspberrypi.com/documentation/computers/raspberry-pi-5.html).
* [Microsoft Docs: `Set-VMFirmware` (Hyper-V Secure Boot)](https://learn.microsoft.com/en-us/powershell/module/hyper-v/set-vmfirmware).
