require("dotenv").config();
const axios = require("axios");

// ตรวจสอบ Environment Variables
const LINE_ACCESS_TOKEN = process.env.LINE_ACCESS_TOKEN;

if (!LINE_ACCESS_TOKEN) {
  console.error("❌ Error: ไม่พบ Environment Variables ที่จำเป็น");
  console.error("กรุณาตรวจสอบไฟล์ .env และตั้งค่า:");
  console.error("  - LINE_ACCESS_TOKEN");
  process.exit(1);
}

// Air4Thai API Endpoint
const AIR4THAI_API = "http://air4thai.pcd.go.th/services/getNewAQI_JSON.php";

// สถานีที่ต้องการ (สามารถเพิ่มได้)
const TARGET_STATIONS = {
  "57t": "สำนักงานทรัพยากรธรรมชาติฯ เชียงราย", // อ.เมือง, เชียงราย
};

// ฟังก์ชันดึงสีและข้อมูลสถานะตามระดับค่าฝุ่น (มาตรฐาน Air4Thai - กรมควบคุมมลพิษ)
function getAirQualityStatus(aqi) {
  if (aqi <= 25) {
    return {
      color: "#34C7E9",
      label: "ดีมาก",
      desc: "ประชาชนทุกคนสามารถดำเนินชีวิตได้ตามปกติ 🍃",
    };
  } else if (aqi <= 50) {
    return {
      color: "#92D050",
      label: "ดี",
      desc: "ทำกิจกรรมกลางแจ้งได้ตามปกติ กลุ่มเสี่ยงควรสังเกตอาการผิดปกติ ✅",
    };
  } else if (aqi <= 100) {
    return {
      color: "#FFD700",
      label: "ปานกลาง",
      desc: "ลดกิจกรรมกลางแจ้งที่ใช้แรงมาก กลุ่มเสี่ยงใช้หน้ากากป้องกัน PM2.5 ⚠️",
    };
  } else if (aqi <= 200) {
    return {
      color: "#FFA500",
      label: "เริ่มมีผลกระทบต่อสุขภาพ",
      desc: "สวมหน้ากากป้องกัน PM2.5 ทุกครั้งที่ออกนอกอาคาร จำกัดเวลากิจกรรมกลางแจ้ง 😷",
    };
  } else {
    return {
      color: "#FF0000",
      label: "มีผลกระทบต่อสุขภาพ",
      desc: "🚨 งดกิจกรรมกลางแจ้ง สวมหน้ากากป้องกัน PM2.5 ทุกครั้ง หากมีอาการผิดปกติให้รีบไปพบแพทย์",
    };
  }
}

// ฟังก์ชันแปลงค่า AQI เป็นสถานะ
function getAQIStatus(aqi) {
  if (aqi <= 25) return { label: "ดีมาก", color: "#34C7E9" };
  if (aqi <= 50) return { label: "ดี", color: "#92D050" };
  if (aqi <= 100) return { label: "ปานกลาง", color: "#FFD700" };
  if (aqi <= 200) return { label: "เริ่มมีผลกระทบ", color: "#FFA500" };
  return { label: "มีผลกระทบ", color: "#FF0000" };
}

async function sendFlexBroadcast() {
  try {
    console.log(`📡 กำลังดึงข้อมูลจาก Air4Thai API...`);

    const response = await axios.get(AIR4THAI_API, { timeout: 15000 });
    const resData = response.data;

    if (!resData.stations || resData.stations.length === 0) {
      console.error("❌ Air4Thai API Error: ไม่พบข้อมูลสถานี");
      return;
    }

    // หาสถานี อ.เมือง, เชียงราย (stationID: 57t)
    const targetStationId = process.env.STATION_ID || "57t";
    const station = resData.stations.find(
      (s) => s.stationID === targetStationId,
    );

    if (!station) {
      console.error(`❌ ไม่พบสถานี ID: ${targetStationId}`);
      console.error(
        "สถานีที่มี:",
        resData.stations.map((s) => `${s.stationID}: ${s.areaTH}`).slice(0, 10),
      );
      return;
    }

    // ดึงข้อมูลจากสถานี
    const aqiData = station.AQILast;
    const pm25Value = parseFloat(aqiData.PM25?.value) || -1;
    const pm25Aqi = parseInt(aqiData.PM25?.aqi) || -1;
    const aqi = parseInt(aqiData.AQI?.aqi) || -1;
    const stationName = station.nameTH;
    const stationArea = station.areaTH;
    const updateTime = `${aqiData.date} ${aqiData.time}`;

    if (pm25Value < 0 || pm25Aqi < 0) {
      console.error("❌ ไม่พบข้อมูล PM 2.5 สำหรับสถานีนี้");
      console.error("ข้อมูลที่มี:", aqiData);
      return;
    }

    console.log(`📊 ข้อมูลที่ได้รับ:`);
    console.log(`   - สถานี: ${stationName}`);
    console.log(`   - พื้นที่: ${stationArea}`);
    console.log(`   - AQI: ${aqi}`);
    console.log(`   - PM2.5 AQI: ${pm25Aqi}`);
    console.log(`   - PM2.5 Value: ${pm25Value} µg/m³`);
    console.log(`   - อัปเดต: ${updateTime}`);

    const status = getAirQualityStatus(pm25Aqi);
    const aqiStatus = getAQIStatus(aqi);

    // ออกแบบ Flex Message ใหม่
    const flexMessage = {
      type: "flex",
      altText: `รายงานฝุ่นวันนี้: ${stationArea} PM2.5 = ${pm25Value} µg/m³`,
      contents: {
        type: "bubble",
        header: {
          type: "box",
          layout: "vertical",
          contents: [
            {
              type: "text",
              text: "🌫️ AIR QUALITY REPORT",
              weight: "bold",
              color: "#ffffff",
              size: "sm",
            },
            {
              type: "text",
              text: "ข้อมูลจาก Air4Thai - กรมควบคุมมลพิษ",
              color: "#ffffffcc",
              size: "xxs",
              margin: "xs",
            },
          ],
          backgroundColor: status.color,
          paddingAll: "lg",
        },
        body: {
          type: "box",
          layout: "vertical",
          contents: [
            {
              type: "text",
              text: stationArea,
              weight: "bold",
              size: "md",
              color: "#111111",
              wrap: true,
            },
            {
              type: "text",
              text: stationName,
              size: "xs",
              color: "#888888",
              margin: "xs",
            },
            {
              type: "box",
              layout: "baseline",
              margin: "lg",
              contents: [
                {
                  type: "text",
                  text: String(pm25Aqi),
                  size: "5xl",
                  weight: "bold",
                  color: status.color,
                  flex: 0,
                },
                {
                  type: "text",
                  text: "AQI",
                  size: "lg",
                  color: "#888888",
                  margin: "md",
                  flex: 0,
                },
              ],
            },
            {
              type: "box",
              layout: "vertical",
              margin: "md",
              contents: [
                {
                  type: "text",
                  text: `สถานะ: ${status.label}`,
                  weight: "bold",
                  size: "md",
                  color: status.color,
                },
                {
                  type: "text",
                  text: status.desc,
                  size: "sm",
                  color: "#555555",
                  wrap: true,
                  margin: "xs",
                },
              ],
            },
            {
              type: "separator",
              margin: "lg",
            },
            {
              type: "box",
              layout: "vertical",
              margin: "lg",
              spacing: "sm",
              contents: [
                {
                  type: "box",
                  layout: "horizontal",
                  contents: [
                    {
                      type: "text",
                      text: "💨 PM2.5",
                      size: "sm",
                      color: "#555555",
                      flex: 0,
                    },
                    {
                      type: "text",
                      text: `${pm25Value} µg/m³`,
                      size: "sm",
                      color: "#111111",
                      align: "end",
                      weight: "bold",
                    },
                  ],
                },
                {
                  type: "box",
                  layout: "horizontal",
                  contents: [
                    {
                      type: "text",
                      text: "📊 AQI รวม",
                      size: "sm",
                      color: "#555555",
                      flex: 0,
                    },
                    {
                      type: "text",
                      text: `${aqi} (${aqiStatus.label})`,
                      size: "sm",
                      color: aqiStatus.color,
                      align: "end",
                      weight: "bold",
                    },
                  ],
                },
              ],
            },
          ],
        },
        footer: {
          type: "box",
          layout: "vertical",
          contents: [
            {
              type: "text",
              text: `อัปเดตล่าสุด: ${updateTime}`,
              size: "xxs",
              color: "#aaaaaa",
              align: "center",
            },
          ],
        },
      },
    };

    console.log(`\n📤 กำลังส่งข้อความไปยัง LINE...`);

    const lineResponse = await axios.post(
      "https://api.line.me/v2/bot/message/broadcast",
      { messages: [flexMessage] },
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${LINE_ACCESS_TOKEN}`,
        },
        timeout: 10000,
      },
    );

    console.log(`✅ ส่งข้อความสำเร็จ!`);
    console.log(
      `📊 สรุปข้อมูล: ${stationArea} | PM2.5 = ${pm25Value} µg/m³ | AQI = ${aqi}`,
    );
    console.log(`📈 Response Status: ${lineResponse.status}`);
  } catch (error) {
    console.error("\n❌ เกิดข้อผิดพลาด:", error.message);

    if (error.response) {
      // API ตอบกลับด้วย error status
      console.error(`🔴 HTTP Status: ${error.response.status}`);
      console.error(
        `📄 Error Details:`,
        JSON.stringify(error.response.data, null, 2),
      );

      if (error.response.status === 401) {
        console.error(
          "\n💡 คำแนะนำ: LINE_ACCESS_TOKEN อาจไม่ถูกต้อง หรือหมดอายุ",
        );
      } else if (error.response.status === 400) {
        console.error("\n💡 คำแนะนำ: รูปแบบ Flex Message อาจไม่ถูกต้อง");
      } else if (error.response.status === 429) {
        console.error(
          "\n💡 คำแนะนำ: ส่งข้อความเกิน rate limit แล้ว รอสักครู่แล้วลองใหม่",
        );
      }
    } else if (error.request) {
      // ส่ง request ไปแล้ว แต่ไม่ได้รับ response
      console.error("🔴 ไม่ได้รับการตอบกลับจาก server");
      console.error("💡 คำแนะนำ: ตรวจสอบการเชื่อมต่อ internet");
    } else {
      // เกิดข้อผิดพลาดอื่นๆ
      console.error("🔴 Error:", error.message);
    }

    // แสดง stack trace สำหรับ debugging
    if (process.env.DEBUG === "true") {
      console.error("\n🐛 Stack Trace:", error.stack);
    }
  }
}

sendFlexBroadcast();
