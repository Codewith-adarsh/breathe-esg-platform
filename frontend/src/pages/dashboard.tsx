import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  BarChart,
  Bar
} from "recharts";

const pieData = [
  { name: "Scope 1", value: 400 },
  { name: "Scope 2", value: 300 },
  { name: "Scope 3", value: 200 },
];

const lineData = [
  { month: "Jan", emissions: 20 },
  { month: "Feb", emissions: 35 },
  { month: "Mar", emissions: 28 },
  { month: "Apr", emissions: 50 },
];

const barData = [
  { facility: "London", emissions: 40 },
  { facility: "New York", emissions: 55 },
  { facility: "Mumbai", emissions: 32 },
];

const COLORS = ["#4ade80", "#60a5fa", "#facc15"];

export default function Dashboard() {
  return (
    <div style={{ padding: "30px", color: "white" }}>

      <h1 style={{
        fontSize: "42px",
        marginBottom: "30px"
      }}>
        ESG Analytics Dashboard
      </h1>

      {/* KPI CARDS */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(4, 1fr)",
        gap: "20px"
      }}>

        <div style={cardStyle}>
          <h2>Total Records</h2>
          <p style={numberStyle}>245</p>
        </div>

        <div style={cardStyle}>
          <h2>Flagged Records</h2>
          <p style={numberStyle}>6</p>
        </div>

        <div style={cardStyle}>
          <h2>Approved Records</h2>
          <p style={numberStyle}>89</p>
        </div>

        <div style={cardStyle}>
          <h2>Total Emissions</h2>
          <p style={numberStyle}>2.4k</p>
        </div>

      </div>

      {/* PIE CHART */}
      <div style={chartContainer}>
        <h2>Scope-wise Emissions</h2>

        <ResponsiveContainer width="100%" height={300}>
          <PieChart>
            <Pie
              data={pieData}
              dataKey="value"
              outerRadius={120}
              label
            >
              {pieData.map((entry, index) => (
                <Cell
                  key={index}
                  fill={COLORS[index % COLORS.length]}
                />
              ))}
            </Pie>

            <Tooltip />
          </PieChart>
        </ResponsiveContainer>
      </div>

      {/* LINE CHART */}
      <div style={chartContainer}>
        <h2>Monthly Emissions Trend</h2>

        <ResponsiveContainer width="100%" height={300}>
          <LineChart data={lineData}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="month" />
            <YAxis />
            <Tooltip />

            <Line
              type="monotone"
              dataKey="emissions"
              stroke="#4ade80"
              strokeWidth={3}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* BAR CHART */}
      <div style={chartContainer}>
        <h2>Facility-wise Emissions</h2>

        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={barData}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="facility" />
            <YAxis />
            <Tooltip />

            <Bar
              dataKey="emissions"
              fill="#60a5fa"
            />
          </BarChart>
        </ResponsiveContainer>
      </div>

    </div>
  );
}

const cardStyle = {
  background: "#1e293b",
  padding: "24px",
  borderRadius: "14px"
};

const chartContainer = {
  background: "#1e293b",
  padding: "24px",
  borderRadius: "14px",
  marginTop: "30px"
};

const numberStyle = {
  fontSize: "42px",
  fontWeight: "bold",
  marginTop: "10px",
  color: "#4ade80"
};