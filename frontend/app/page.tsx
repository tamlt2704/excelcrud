import Navbar from './components/Navbar';

export default function Home() {
  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <div className="text-center space-y-8">
          <h1 className="text-5xl font-bold text-gray-900">
            Transform Your Excel Files into Web Apps
          </h1>
          <p className="text-xl text-gray-600 max-w-2xl mx-auto">
            Upload your Excel spreadsheets and instantly convert them into interactive web applications
          </p>
          <div className="flex gap-4 justify-center">
            <a href="/register" className="bg-blue-600 text-white px-8 py-3 rounded-lg text-lg font-semibold hover:bg-blue-700">
              Get Started
            </a>
            <a href="/dashboard" className="bg-white text-blue-600 px-8 py-3 rounded-lg text-lg font-semibold border-2 border-blue-600 hover:bg-blue-50">
              View Demo
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}
