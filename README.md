# NUTECH BreachQuest: The Missing Paper (3D Campus Virtual Tour)

![NUTECH Logo](public/Logo-nutech.png)

An interactive 3D campus escape-room / virtual tour for the **National University of Technology (NUTECH), I-12 Islamabad**, built with Three.js and modern web technologies.

![Campus Preview](icon2.png)

## Features

### 🎮 Interactive Navigation

- First-person perspective navigation
- Intuitive keyboard (WASD/Arrow keys) and touch controls
- Adjustable movement speeds
- Collision detection for realistic building interaction
- Dynamic camera rotation with mouse/touch input

### 🏛️ Campus Exploration

- Detailed 3D models of campus buildings
- Real-time building information display
- Interactive building selection
- Faculty-wise organization
- Comprehensive facility listings

### 🗺️ Navigation Aids

- Smart pathfinding system with visual guides
- Interactive mini-map
- Building search functionality
- Teleportation to key locations
- Visual path indicators

### 💡 User Experience

- Interactive guided tour for new users
- Responsive design for all devices
- Procedural 2:00 AM night ambience (night birds, crickets, soft breeze & leaf rustles, subtle cyber drone)
- Walking sound effects and puzzle SFX, with independent ambience/SFX toggles
- Loading progress indicators
- Fallback 2D map for low-end devices

### 🎯 Performance

- Level of Detail (LOD) optimization
- Progressive asset loading
- Optimized 3D models
- Mobile-friendly rendering
- Efficient pathfinding algorithms

## Technology Stack

- **Three.js** - 3D graphics engine
- **GSAP** - Animations
- **Shepherd.js** - Interactive tour guide
- **DRACOLoader** - 3D model compression

## Getting Started

### Prerequisites

- Node.js (version 14 or higher)
- Modern web browser with WebGL support

### Installation

1. Clone the repository
   \`\`\`bash
   git clone [repository-url]
   cd myapp
   \`\`\`

2. Install dependencies
   \`\`\`bash
   npm install
   \`\`\`

3. Start development server
   \`\`\`bash
   npm run dev
   \`\`\`

## Usage

### Basic Navigation

- **WASD/Arrow Keys**: Movement (Desktop)
- **Mouse**: Look around (Desktop)
- **Touch**: Swipe to look around (Mobile)
- **On-screen Controls**: Movement (Mobile)

### Features

- Click/tap building info blocks for information
- Use search bar to find locations
- Follow highlighted paths to destinations
- Access mini-map for overview
- Adjust movement speed as needed

## Project Structure

\`\`\`
myapp/
├── main.js # Main application logic
├── index.html # HTML structure
├── style.css # Styling
├── glt/ # 3D models
├── D-soundz/ # Audio files
└── img/ # Images and textures
\`\`\`

## Performance Optimization

- **LOD System**: Automatically adjusts model detail based on distance
- **Asset Loading**: Progressive loading with status indicators
- **Model Compression**: Using DRACO compression for 3D models
- **Memory Management**: Efficient resource handling
- **Mobile Optimization**: Responsive design and touch controls

## Accessibility

- Keyboard navigation support
- Touch-friendly interface
- Alternative 2D map view
- Clear visual indicators
- Responsive text sizing

## Browser Support

- Chrome (recommended)
- Firefox
- Safari
- Edge
- Mobile browsers with WebGL support

## Contributing

1. Fork the repository
2. Create your feature branch (\`git checkout -b feature/AmazingFeature\`)
3. Commit your changes (\`git commit -m 'Add some AmazingFeature'\`)
4. Push to the branch (\`git push origin feature/AmazingFeature\`)
5. Open a Pull Request

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details

## Contact

Awulor Chukwudi Francis - [awulorfrancis@gmail.com]
Project Link: [fuowestcampv7.netlify.app]

## Acknowledgments

- NATIONAL UNIVERSITY OF TECHNOLOGY
- Three.js community
- Contributors and testers
- GSAP community
- Dieu
